import { describe, expect, test } from "vitest";
import { parseSdmMessage } from "../src/google/events.js";
import { isStreamExtendUnsupported, msUntilRefresh, normalizeOfferSdp } from "../src/google/streamSession.js";

describe("parseSdmMessage", () => {
  test("maps a doorbell chime to a live-stream event", () => {
    const parsed = parseSdmMessage({
      eventId: "root-event",
      timestamp: "2019-01-01T00:00:01Z",
      resourceUpdate: {
        name: "enterprises/project/devices/front-door",
        events: {
          "sdm.devices.events.DoorbellChime.Chime": {
            eventId: "chime-1",
            eventSessionId: "session",
          },
        },
      },
    });
    expect(parsed.events).toHaveLength(1);
    expect(parsed.events[0]).toMatchObject({
      eventId: "chime-1",
      deviceName: "enterprises/project/devices/front-door",
      type: "doorbell",
      opensLiveStream: true,
      timestamp: "2019-01-01T00:00:01Z",
    });
  });

  test("keeps motion and person events from the same message", () => {
    const parsed = parseSdmMessage({
      timestamp: "2019-01-01T00:00:01Z",
      resourceUpdate: {
        name: "enterprises/project/devices/front-door",
        events: {
          "sdm.devices.events.CameraMotion.Motion": { eventId: "motion-1" },
          "sdm.devices.events.CameraPerson.Person": { eventId: "person-1" },
        },
      },
    });
    expect(parsed.events.map((event) => event.type).sort()).toEqual(["motion", "person"]);
    expect(parsed.events.every((event) => !event.opensLiveStream)).toBe(true);
  });

  test("reads a connectivity update and an unknown event", () => {
    const parsed = parseSdmMessage({
      eventId: "status-1",
      timestamp: "2019-01-01T00:00:01Z",
      resourceUpdate: {
        name: "enterprises/project/devices/front-door",
        traits: { "sdm.devices.traits.Connectivity": { status: "OFFLINE" } },
        events: { "sdm.devices.events.SomeFuture.Event": { eventId: "future-1" } },
      },
    });
    expect(parsed.status).toEqual({ deviceName: "enterprises/project/devices/front-door", online: false });
    expect(parsed.events[0]).toMatchObject({ type: "other", opensLiveStream: false });
  });

  test("ignores messages that are not device updates", () => {
    expect(parseSdmMessage(null)).toEqual({ events: [], status: null });
    expect(parseSdmMessage({ eventId: "x" })).toEqual({ events: [], status: null });
  });
});

describe("stream session helpers", () => {
  test("schedules a refresh shortly before the stream expires", () => {
    const now = Date.parse("2026-11-27T12:00:00Z");
    expect(msUntilRefresh("2026-11-27T12:05:00Z", now)).toBe(280_000);
    expect(msUntilRefresh("not-a-date", now)).toBe(280_000);
    expect(msUntilRefresh("2026-11-27T12:00:10Z", now)).toBe(5_000);
  });

  test("keeps a trailing newline on the SDP offer", () => {
    expect(normalizeOfferSdp("v=0")).toBe("v=0\n");
    expect(normalizeOfferSdp("v=0\n")).toBe("v=0\n");
  });

  test("recognizes doorbells that cannot extend a stream", () => {
    expect(isStreamExtendUnsupported("FAILED_PRECONDITION", "Command is not supported for doorbell.")).toBe(true);
    expect(isStreamExtendUnsupported("FAILED_PRECONDITION", "The camera is not available for streaming.")).toBe(false);
  });
});
