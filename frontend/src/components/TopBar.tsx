import { useEffect, useState } from "react";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import NotificationsActiveRoundedIcon from "@mui/icons-material/NotificationsActiveRounded";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import VolumeOffRoundedIcon from "@mui/icons-material/VolumeOffRounded";
import VolumeUpRoundedIcon from "@mui/icons-material/VolumeUpRounded";
import { AppBar, Box, Chip, IconButton, Stack, Toolbar, Tooltip, Typography } from "@mui/material";
import { useAuth } from "../auth/AuthContext";
import { primeAudio } from "../lib/chime";
import { enableNotifications } from "../lib/notifications";
import { useRealtime } from "../realtime/RealtimeContext";
import { BellMark } from "./BellMark";

const MUTE_KEY = "thebell.muted";

export function useChimeMuted() {
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_KEY) === "true");
  useEffect(() => {
    localStorage.setItem(MUTE_KEY, String(muted));
  }, [muted]);
  return { muted, setMuted };
}

export function TopBar({
  muted,
  onToggleMute,
  onOpenSettings,
}: {
  muted: boolean;
  onToggleMute: () => void;
  onOpenSettings: () => void;
}) {
  const { user, logout } = useAuth();
  const { connected } = useRealtime();
  const [permission, setPermission] = useState<NotificationPermission>(
    "Notification" in window ? Notification.permission : "denied",
  );

  return (
    <AppBar position="sticky" color="transparent" elevation={0} sx={{ borderBottom: 1, borderColor: "divider" }}>
      <Toolbar sx={{ gap: 1.5, minHeight: 72 }}>
        <BellMark size={36} />
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="h5" noWrap>
            Nest Doorbell
          </Typography>
          <Typography variant="body2" color="text.secondary" noWrap>
            {user ? user.username : "Dashboard"}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} sx={{ alignItems: "center" }}>
          <Chip
            size="small"
            label={connected ? "Live updates" : "Updates paused"}
            color={connected ? "success" : "default"}
            variant={connected ? "filled" : "outlined"}
          />
          {permission !== "granted" ? (
            <Tooltip title="Allow browser notifications">
              <IconButton
                aria-label="Enable notifications"
                onClick={() => {
                  primeAudio();
                  void enableNotifications().then(setPermission);
                }}
              >
                <NotificationsActiveRoundedIcon />
              </IconButton>
            </Tooltip>
          ) : null}
          <Tooltip title={muted ? "Unmute doorbell chime" : "Mute doorbell chime"}>
            <IconButton
              aria-label={muted ? "Unmute doorbell chime" : "Mute doorbell chime"}
              onClick={() => {
                primeAudio();
                onToggleMute();
              }}
              color={muted ? "warning" : "inherit"}
            >
              {muted ? <VolumeOffRoundedIcon /> : <VolumeUpRoundedIcon />}
            </IconButton>
          </Tooltip>
          <Tooltip title="Backend settings">
            <IconButton aria-label="Backend settings" onClick={onOpenSettings}>
              <SettingsRoundedIcon />
            </IconButton>
          </Tooltip>
          <Tooltip title="Sign out">
            <IconButton aria-label="Sign out" onClick={logout}>
              <LogoutRoundedIcon />
            </IconButton>
          </Tooltip>
        </Stack>
      </Toolbar>
    </AppBar>
  );
}
