import { useEffect, useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  IconButton,
  InputAdornment,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import SettingsRoundedIcon from "@mui/icons-material/SettingsRounded";
import VisibilityOffRoundedIcon from "@mui/icons-material/VisibilityOffRounded";
import VisibilityRoundedIcon from "@mui/icons-material/VisibilityRounded";
import { ApiError } from "../api/client";
import { useAuth } from "../auth/AuthContext";
import { BellMark } from "../components/BellMark";
import { SettingsDialog } from "../components/SettingsDialog";
import { primeAudio } from "../lib/chime";

export function LoginPage() {
  const { token, ready, api, login, register } = useAuth();
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .health()
      .then(() => {
        if (!cancelled) setOffline(false);
      })
      .catch(() => {
        if (!cancelled) setOffline(true);
      });
    api
      .setup()
      .then((result) => {
        if (!cancelled) setNeedsSetup(result.needsSetup);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [api]);

  if (!ready) {
    return (
      <Stack sx={{ minHeight: "100vh", alignItems: "center", justifyContent: "center" }}>
        <CircularProgress />
      </Stack>
    );
  }
  if (token) return <Navigate to="/" replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    primeAudio();
    setBusy(true);
    setError(null);
    try {
      if (needsSetup) await register(username, password);
      else await login(username, password);
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not sign in.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Stack sx={{ minHeight: "100vh", alignItems: "center", justifyContent: "center", px: 2, py: 6 }}>
      <Paper sx={{ width: "100%", maxWidth: 440, p: { xs: 3, sm: 4 } }}>
        <Stack spacing={2.5}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
            <BellMark />
            <Box sx={{ flexGrow: 1 }}>
              <Typography variant="overline" color="text.secondary">
                Home
              </Typography>
              <Typography variant="h4">Nest Doorbell</Typography>
            </Box>
            <IconButton aria-label="Backend settings" onClick={() => setSettingsOpen(true)}>
              <SettingsRoundedIcon />
            </IconButton>
          </Stack>
          <Typography color="text.secondary">
            Live view and ring alerts for your front door.
          </Typography>
          {offline ? (
            <Alert
              severity="warning"
              action={
                <Button color="inherit" size="small" onClick={() => setSettingsOpen(true)}>
                  Backend
                </Button>
              }
            >
              The dashboard cannot reach the API. If this page is on GitHub Pages, set the URL of the doorbell server running at home.
            </Alert>
          ) : null}
          <Box component="form" onSubmit={(event) => void submit(event)}>
            <Stack spacing={2}>
              <TextField
                label="Username"
                value={username}
                onChange={(event) => setUsername(event.target.value)}
                autoComplete="username"
                required
                fullWidth
              />
              <TextField
                label="Password"
                type={showPassword ? "text" : "password"}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={needsSetup ? "new-password" : "current-password"}
                required
                fullWidth
                helperText={needsSetup ? "At least 10 characters. This creates the only account." : " "}
                slotProps={{
                  input: {
                    endAdornment: (
                      <InputAdornment position="end">
                        <IconButton
                          aria-label={showPassword ? "Hide password" : "Show password"}
                          onClick={() => setShowPassword((current) => !current)}
                          edge="end"
                        >
                          {showPassword ? <VisibilityOffRoundedIcon /> : <VisibilityRoundedIcon />}
                        </IconButton>
                      </InputAdornment>
                    ),
                  },
                }}
              />
              {error ? <Alert severity="error">{error}</Alert> : null}
              <Button type="submit" variant="contained" size="large" disabled={busy || needsSetup === null}>
                {busy ? "Please wait…" : needsSetup ? "Create account" : "Sign in"}
              </Button>
            </Stack>
          </Box>
        </Stack>
      </Paper>
      <SettingsDialog
        open={settingsOpen}
        onClose={() => {
          setSettingsOpen(false);
          setOffline(false);
          void api.health().then(() => setOffline(false)).catch(() => setOffline(true));
        }}
      />
    </Stack>
  );
}
