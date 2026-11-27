import { useCallback, useEffect, useState } from "react";
import NotificationsActiveRoundedIcon from "@mui/icons-material/NotificationsActiveRounded";
import RefreshRoundedIcon from "@mui/icons-material/RefreshRounded";
import VideocamRoundedIcon from "@mui/icons-material/VideocamRounded";
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  CircularProgress,
  Container,
  Snackbar,
  Stack,
  Typography,
} from "@mui/material";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { EventLog } from "../components/EventLog";
import { LiveStreamDialog } from "../components/LiveStreamDialog";
import { SettingsDialog } from "../components/SettingsDialog";
import { TopBar, useChimeMuted } from "../components/TopBar";
import { isAudioPrimed, onAudioPrimed, playChime, primeAudio } from "../lib/chime";
import { notify } from "../lib/notifications";
import { formatWhen } from "../lib/time";
import { useRealtime } from "../realtime/RealtimeContext";
import { useSettings } from "../settings/SettingsContext";
import type { Device, DoorbellEvent, GoogleStatus, Health, Summary } from "../types";

function StatusCard({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <Card>
      <CardContent>
        <Typography variant="overline" color="text.secondary">
          {label}
        </Typography>
        <Typography variant="h5" sx={{ mt: 0.5 }}>
          {value}
        </Typography>
        {detail ? (
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>
            {detail}
          </Typography>
        ) : null}
      </CardContent>
    </Card>
  );
}

export function DashboardPage() {
  const { api, ready } = useAuth();
  const { connected, subscribe, subscribeStatus } = useRealtime();
  const { mixedContent } = useSettings();
  const { muted, setMuted } = useChimeMuted();
  const [health, setHealth] = useState<Health | null>(null);
  const [google, setGoogle] = useState<GoogleStatus | null>(null);
  const [devices, setDevices] = useState<Device[]>([]);
  const [events, setEvents] = useState<DoorbellEvent[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [liveOpen, setLiveOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [soundReady, setSoundReady] = useState(isAudioPrimed);

  const load = useCallback(async () => {
    const [nextHealth, nextGoogle, nextDevices, nextEvents, nextSummary] = await Promise.all([
      api.health(),
      api.googleStatus(),
      api.devices(),
      api.events(),
      api.summary(),
    ]);
    setHealth(nextHealth);
    setGoogle(nextGoogle);
    setDevices(nextDevices.devices);
    setEvents(nextEvents.events);
    setSummary(nextSummary);
    setSelectedId((current) => current ?? nextDevices.devices.find((device) => device.supportsLiveStream)?.id ?? nextDevices.devices[0]?.id ?? null);
  }, [api]);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    setLoading(true);
    load()
      .catch((caught) => {
        if (!cancelled) setError(caught instanceof ApiError ? caught.message : "Could not load the dashboard.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [ready, load]);

  useEffect(() => onAudioPrimed(() => setSoundReady(true)), []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const flag = params.get("google");
    if (!flag) return;
    setNotice(flag === "connected" ? "Google account connected." : "Google connection failed. Try again.");
    params.delete("google");
    const query = params.toString();
    window.history.replaceState({}, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    if (flag === "connected") void load().catch(() => undefined);
  }, [load]);

  useEffect(() => {
    return subscribe((event) => {
      if (event.type === "doorbell") {
        if (!muted) playChime();
        notify("Someone is at the door", event.deviceName);
        setSelectedId(event.deviceId);
        setLiveOpen(true);
      } else if (event.type === "person") {
        notify("Person at the door", event.deviceName);
      } else if (event.type === "motion") {
        notify("Motion at the door", event.deviceName);
      }
      void load().catch(() => undefined);
    });
  }, [subscribe, muted, load]);

  useEffect(() => {
    return subscribeStatus(() => {
      void load().catch(() => undefined);
    });
  }, [subscribeStatus, load]);

  const selected = devices.find((device) => device.id === selectedId) ?? null;
  const cameraValue = !selected ? "No camera" : selected.status === "ONLINE" ? "Online" : selected.status === "OFFLINE" ? "Offline" : "Unknown";

  async function refreshDevices() {
    setError(null);
    try {
      const result = await api.refreshDevices();
      setDevices(result.devices);
      setSelectedId((current) => current ?? result.devices[0]?.id ?? null);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not refresh devices.");
    }
  }

  async function connectGoogle() {
    try {
      const result = await api.googleAuthUrl();
      window.location.assign(result.url);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not start Google sign-in.");
    }
  }

  async function testRing() {
    primeAudio();
    try {
      await api.simulate("doorbell");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not simulate a ring.");
    }
  }

  if (!ready || loading) {
    return (
      <Stack sx={{ minHeight: "100vh", alignItems: "center", justifyContent: "center" }}>
        <CircularProgress />
      </Stack>
    );
  }

  return (
    <Box onPointerDown={primeAudio} sx={{ minHeight: "100vh" }}>
      <TopBar muted={muted} onToggleMute={() => setMuted((current) => !current)} onOpenSettings={() => setSettingsOpen(true)} />
      <Container sx={{ py: { xs: 2.5, sm: 4 } }}>
        <Stack spacing={2.5}>
          {!soundReady ? (
            <Alert severity="info">Click anywhere to allow the doorbell chime. Browsers block sound until you do.</Alert>
          ) : null}
          {mixedContent ? (
            <Alert severity="warning">
              This page is HTTPS and the backend URL is HTTP. The browser will block live video and alerts until the backend URL is HTTPS.
            </Alert>
          ) : null}
          {error ? <Alert severity="error">{error}</Alert> : null}
          {google && !google.configured ? (
            <Alert severity="warning">
              The API is missing Google credentials. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_PROJECT_ID, and GOOGLE_REDIRECT_URI on the server, then restart it.
            </Alert>
          ) : null}
          {google?.configured && !google.connected ? (
            <Alert
              severity="info"
              action={
                <Button color="inherit" size="small" onClick={() => void connectGoogle()}>
                  Connect Google
                </Button>
              }
            >
              Connect the Google account that owns the Nest doorbell. Ring history needs a Pub/Sub subscription as well.
            </Alert>
          ) : null}
          {!health?.pubsubConfigured && google?.connected ? (
            <Alert severity="info">
              Live view can run now. Doorbell rings will not arrive until PUBSUB_SUBSCRIPTION and a Google Cloud service account are set on the server.
            </Alert>
          ) : null}

          <Box
            sx={{
              display: "grid",
              gap: 2,
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "repeat(4, 1fr)" },
            }}
          >
            <StatusCard label="Camera" value={cameraValue} detail={selected?.name ?? "Sync a doorbell to begin"} />
            <StatusCard label="Last ring" value={summary?.lastDoorbellAt ? formatWhen(summary.lastDoorbellAt) : "No rings yet"} />
            <StatusCard
              label="Connection"
              value={connected ? "Receiving" : "Reconnecting"}
              detail={health ? "API is reachable" : "API is not reachable"}
            />
            <StatusCard
              label="Google"
              value={google?.connected ? "Connected" : "Not connected"}
              detail={google?.connected ? "Doorbell account linked" : google?.configured ? "Ready to connect" : "Add OAuth settings on the server"}
            />
          </Box>

          <Stack direction={{ xs: "column", sm: "row" }} spacing={1.25}>
            <Button
              variant="contained"
              size="large"
              startIcon={<VideocamRoundedIcon />}
              disabled={!selected}
              onClick={() => {
                primeAudio();
                setLiveOpen(true);
              }}
            >
              Live view
            </Button>
            <Button variant="outlined" startIcon={<RefreshRoundedIcon />} onClick={() => void refreshDevices()}>
              Sync doorbell
            </Button>
            {health?.simulationEnabled ? (
              <Button variant="outlined" startIcon={<NotificationsActiveRoundedIcon />} onClick={() => void testRing()}>
                Test ring
              </Button>
            ) : null}
            {devices.length > 1 ? (
              <Stack direction="row" spacing={1} sx={{ alignItems: "center", flexWrap: "wrap" }}>
                {devices.map((device) => (
                  <Button
                    key={device.id}
                    variant={device.id === selectedId ? "contained" : "text"}
                    onClick={() => setSelectedId(device.id)}
                  >
                    {device.name}
                  </Button>
                ))}
              </Stack>
            ) : null}
          </Stack>

          <EventLog events={events} />
        </Stack>
      </Container>
      <LiveStreamDialog
        open={liveOpen && Boolean(selectedId)}
        deviceId={selectedId}
        deviceName={selected?.name ?? "Doorbell"}
        onClose={() => setLiveOpen(false)}
      />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Snackbar
        open={Boolean(notice)}
        autoHideDuration={4000}
        onClose={() => setNotice(null)}
        message={notice ?? ""}
      />
    </Box>
  );
}
