import { useEffect, useRef, useState } from "react";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import FullscreenRoundedIcon from "@mui/icons-material/FullscreenRounded";
import {
  Box,
  Button,
  Dialog,
  DialogContent,
  IconButton,
  LinearProgress,
  Stack,
  Typography,
} from "@mui/material";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";

type Phase = "connecting" | "live" | "refreshing" | "error";

function msUntilRefresh(expiresAt: string): number {
  const expiry = Date.parse(expiresAt);
  if (Number.isNaN(expiry)) return 4 * 60 * 1000;
  return Math.max(5000, expiry - Date.now() - 20000);
}

function waitForIce(pc: RTCPeerConnection, timeoutMs: number): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      window.clearTimeout(timer);
      pc.removeEventListener("icegatheringstatechange", onChange);
      resolve();
    };
    const onChange = () => {
      if (pc.iceGatheringState === "complete") finish();
    };
    const timer = window.setTimeout(finish, timeoutMs);
    pc.addEventListener("icegatheringstatechange", onChange);
  });
}

function formatRemaining(expiresAt: string | null, now: number): string {
  if (!expiresAt) return "";
  const remaining = Math.max(0, Date.parse(expiresAt) - now);
  const seconds = Math.round(remaining / 1000);
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

export function LiveStreamDialog({
  open,
  deviceId,
  deviceName,
  onClose,
}: {
  open: boolean;
  deviceId: string | null;
  deviceName: string;
  onClose: () => void;
}) {
  const { api } = useAuth();
  const videoRef = useRef<HTMLVideoElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const sessionRef = useRef<{ mediaSessionId: string; expiresAt: string } | null>(null);
  const generation = useRef(0);
  const extendDisabled = useRef(false);
  const timerRef = useRef<number | null>(null);
  const [phase, setPhase] = useState<Phase>("connecting");
  const [message, setMessage] = useState("Connecting to the doorbell…");
  const [needsTap, setNeedsTap] = useState(false);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!open || !deviceId) return;
    const activeDevice = deviceId;
    let cancelled = false;
    extendDisabled.current = false;

    const clearRefresh = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const stopPeer = () => {
      pcRef.current?.close();
      pcRef.current = null;
      if (videoRef.current) videoRef.current.srcObject = null;
    };

    const stopRemote = async (id: string, mediaSessionId: string) => {
      try {
        await api.stopStream(id, mediaSessionId);
      } catch {
        // The session may already have expired.
      }
    };

    const schedule = (nextExpires: string, run: () => void) => {
      clearRefresh();
      setExpiresAt(nextExpires);
      timerRef.current = window.setTimeout(run, msUntilRefresh(nextExpires));
    };

    const start = async (attempt: number) => {
      const ticket = ++generation.current;
      clearRefresh();
      setPhase(attempt === 0 ? "connecting" : "refreshing");
      setMessage(attempt === 0 ? "Connecting to the doorbell…" : "Refreshing the live stream…");
      setNeedsTap(false);

      const previous = sessionRef.current;
      sessionRef.current = null;
      stopPeer();
      if (previous) await stopRemote(activeDevice, previous.mediaSessionId);
      if (cancelled || ticket !== generation.current) return;

      // Nest requires audio, then video, then a data channel, with audio set to receive only.
      const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
      pcRef.current = pc;
      const media = new MediaStream();
      pc.addTransceiver("audio", { direction: "recvonly" });
      pc.addTransceiver("video", { direction: "recvonly" });
      pc.createDataChannel("nest");
      pc.ontrack = (event) => {
        media.addTrack(event.track);
        if (videoRef.current) {
          videoRef.current.srcObject = media;
          void videoRef.current.play().catch(() => setNeedsTap(true));
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        await waitForIce(pc, 2500);
        if (cancelled || ticket !== generation.current) return;
        const sdp = pc.localDescription?.sdp;
        if (!sdp) throw new ApiError("The browser did not produce a stream offer", 0, "sdp");
        const session = await api.startStream(activeDevice, sdp);
        if (cancelled || ticket !== generation.current) {
          await stopRemote(activeDevice, session.mediaSessionId);
          pc.close();
          return;
        }
        await pc.setRemoteDescription({ type: "answer", sdp: session.answerSdp });
        sessionRef.current = { mediaSessionId: session.mediaSessionId, expiresAt: session.expiresAt };
        setPhase("live");
        setMessage("");
        schedule(session.expiresAt, () => void keepAlive());
      } catch (error) {
        if (cancelled || ticket !== generation.current) return;
        pc.close();
        const friendly =
          error instanceof ApiError
            ? error.message
            : "The live stream stopped.";
        const terminal =
          error instanceof ApiError &&
          (error.code === "google_not_connected" || error.code === "google_not_configured" || error.code === "network");
        if (!terminal && attempt < 2) {
          window.setTimeout(() => {
            if (!cancelled) void start(attempt + 1);
          }, 1500);
          setPhase("refreshing");
          setMessage("Reconnecting…");
          return;
        }
        setPhase("error");
        setMessage(friendly);
      }
    };

    const keepAlive = async () => {
      const current = sessionRef.current;
      if (!current || cancelled) return;
      if (!extendDisabled.current) {
        try {
          const next = await api.extendStream(activeDevice, current.mediaSessionId);
          const extended = Date.parse(next.expiresAt) > Date.parse(current.expiresAt) + 5000;
          if (extended) {
            sessionRef.current = { mediaSessionId: next.mediaSessionId, expiresAt: next.expiresAt };
            schedule(next.expiresAt, () => void keepAlive());
            return;
          }
          extendDisabled.current = true;
        } catch (error) {
          if (error instanceof ApiError && error.code === "stream_extend_unsupported") {
            extendDisabled.current = true;
          }
        }
      }
      if (!cancelled) await start(1);
    };

    void start(0);

    return () => {
      cancelled = true;
      generation.current += 1;
      clearRefresh();
      const session = sessionRef.current;
      sessionRef.current = null;
      stopPeer();
      if (session) void stopRemote(activeDevice, session.mediaSessionId);
    };
  }, [open, deviceId, api]);

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="lg">
      <DialogContent sx={{ p: { xs: 1.5, sm: 2.5 } }}>
        <Stack direction="row" sx={{ alignItems: "center", mb: 1.5 }} spacing={1}>
          <Box sx={{ flexGrow: 1 }}>
            <Typography variant="h5">{deviceName}</Typography>
            <Typography variant="body2" color="text.secondary">
              {phase === "live" && expiresAt
                ? `Session refreshes in ${formatRemaining(expiresAt, now)}`
                : phase === "error"
                  ? "Live view unavailable"
                  : "Opening the camera"}
            </Typography>
          </Box>
          <IconButton
            aria-label="Fullscreen"
            onClick={() => void frameRef.current?.requestFullscreen?.()}
          >
            <FullscreenRoundedIcon />
          </IconButton>
          <IconButton aria-label="Close live view" onClick={onClose}>
            <CloseRoundedIcon />
          </IconButton>
        </Stack>
        <Box
          ref={frameRef}
          sx={{ position: "relative", bgcolor: "black", borderRadius: 2, overflow: "hidden", aspectRatio: "16 / 9" }}
        >
          <video
            ref={videoRef}
            autoPlay
            playsInline
            style={{ width: "100%", height: "100%", objectFit: "contain", background: "black" }}
          />
          {phase !== "live" ? (
            <Stack
              spacing={1.5}
              sx={{
                position: "absolute",
                inset: 0,
                alignItems: "center",
                justifyContent: "center",
                px: 3,
                textAlign: "center",
                bgcolor: "rgba(0,0,0,0.55)",
              }}
            >
              {phase !== "error" ? <LinearProgress sx={{ width: "40%", maxWidth: 240 }} /> : null}
              <Typography>{message}</Typography>
              {phase === "error" ? (
                <Button variant="contained" onClick={onClose}>
                  Close
                </Button>
              ) : null}
            </Stack>
          ) : null}
          {needsTap ? (
            <Button
              variant="contained"
              sx={{ position: "absolute", left: "50%", bottom: 16, transform: "translateX(-50%)" }}
              onClick={() => {
                void videoRef.current?.play().then(() => setNeedsTap(false)).catch(() => setNeedsTap(true));
              }}
            >
              Tap to play
            </Button>
          ) : null}
        </Box>
      </DialogContent>
    </Dialog>
  );
}
