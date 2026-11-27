import { Chip, Paper, Stack, Typography } from "@mui/material";
import { formatWhen } from "../lib/time";
import type { DoorbellEvent } from "../types";

const LABEL: Record<string, string> = {
  doorbell: "Ring",
  motion: "Motion",
  person: "Person",
  sound: "Sound",
  other: "Event",
};

const COLOR: Record<string, "primary" | "warning" | "success" | "default"> = {
  doorbell: "primary",
  motion: "warning",
  person: "success",
  sound: "default",
  other: "default",
};

export function EventLog({ events }: { events: DoorbellEvent[] }) {
  return (
    <Paper sx={{ p: { xs: 2, sm: 3 } }}>
      <Typography variant="h5" sx={{ mb: 2 }}>
        Event log
      </Typography>
      {events.length === 0 ? (
        <Typography color="text.secondary">Rings, motion, and person events will show up here.</Typography>
      ) : (
        <Stack spacing={1.25}>
          {events.map((event) => (
            <Stack
              key={event.id}
              direction={{ xs: "column", sm: "row" }}
              spacing={1}
              sx={{
                alignItems: { sm: "center" },
                justifyContent: "space-between",
                py: 1.25,
                borderTop: 1,
                borderColor: "divider",
              }}
            >
              <Stack direction="row" spacing={1.25} sx={{ alignItems: "center" }}>
                <Chip size="small" label={LABEL[event.type] ?? "Event"} color={COLOR[event.type] ?? "default"} />
                <Typography>{event.deviceName}</Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {formatWhen(event.timestamp)}
              </Typography>
            </Stack>
          ))}
        </Stack>
      )}
    </Paper>
  );
}
