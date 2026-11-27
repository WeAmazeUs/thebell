import { useEffect, useState } from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
} from "@mui/material";
import { ApiError, createApi } from "../api/client";
import { normalizeApiBase, useSettings } from "../settings/SettingsContext";

export function SettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { apiBase, saveApiBase, pageIsHttps } = useSettings();
  const [draft, setDraft] = useState(apiBase);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setDraft(apiBase);
      setResult(null);
      setError(null);
    }
  }, [open, apiBase]);

  function save() {
    saveApiBase(draft);
    setResult("Saved. The dashboard will use this backend.");
    setError(null);
  }

  async function test() {
    const next = normalizeApiBase(draft);
    saveApiBase(next);
    setBusy(true);
    setResult(null);
    setError(null);
    const client = createApi({
      apiBase: next,
      getToken: () => localStorage.getItem("thebell.token"),
      onUnauthorized: () => undefined,
    });
    try {
      const health = await client.health();
      setResult(
        health.ok
          ? `Connected. Google OAuth ${health.googleConfigured ? "is configured" : "is not configured"}. Ring events ${health.pubsubConfigured ? "are configured" : "need Pub/Sub"}.`
          : "The backend responded, but it is not healthy.",
      );
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "Could not reach the backend.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm">
      <DialogTitle>Backend</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <TextField
            label="Backend URL"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="https://bell.example.com"
            helperText="Leave empty when the page and API share an origin, such as the Docker site on port 8080."
            fullWidth
            autoFocus
          />
          {pageIsHttps && normalizeApiBase(draft).startsWith("http://") ? (
            <Alert severity="warning">
              This page is HTTPS, so the browser will block an HTTP backend. Put the API behind HTTPS (Caddy, nginx, or a tunnel) and use that URL.
            </Alert>
          ) : null}
          {result ? <Alert severity="success">{result}</Alert> : null}
          {error ? <Alert severity="error">{error}</Alert> : null}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Close</Button>
        <Button onClick={save}>Save</Button>
        <Button variant="contained" onClick={() => void test()} disabled={busy}>
          {busy ? "Testing…" : "Test connection"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
