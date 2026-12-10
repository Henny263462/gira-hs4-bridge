<script lang="ts">
  import { onMount } from "svelte";
  import {
    BOOLEAN_KINDS,
    changeText,
    clock,
    fetchActivity,
    isTrue,
    NUMERIC_KINDS,
    numericOf,
    originText,
    type ActivityEntry,
    type ActivityResponse,
  } from "./activity.ts";
  import { capabilityLabel, capabilityValue, formatCapabilityValue, type DeviceWithState } from "./deviceState.ts";
  import Sparkline from "./Sparkline.svelte";
  import { connectEvents } from "./ws.ts";

  let { device }: { device: DeviceWithState } = $props();

  let data = $state<ActivityResponse | null>(null);
  let entries = $state<ActivityEntry[]>([]);
  let error = $state("");
  let now = $state(Date.now());

  const windowMs = $derived((data?.retentionHours ?? 12) * 3_600_000);
  const since = $derived(now - windowMs);
  /** Oldest first; commands are intents, the HomeServer's echo is the truth. */
  const changes = $derived(entries.filter((entry) => entry.kind !== "command").reverse());

  const booleanCaps = $derived(
    device.capabilities.filter((cap) => BOOLEAN_KINDS.has(cap.kind) && cap.kind !== "tilt"),
  );
  const numericCaps = $derived(device.capabilities.filter((cap) => NUMERIC_KINDS.has(cap.kind)));

  function activeLabel(kind: string, on: boolean): string {
    if (kind === "contact") return on ? "Open" : "Closed";
    if (kind === "position") return on ? "Down" : "Up";
    return on ? "On" : "Off";
  }

  /** On/off band across the window, built from the recorded transitions. */
  function band(capId: string, kind: string) {
    const list = changes.filter((entry) => entry.capability === capId);
    const segments: { from: number; to: number; state: "on" | "off" | "unknown" }[] = [];
    const current = capabilityValue(device.capabilities.find((cap) => cap.id === capId)!, device.state);
    let state: "on" | "off" | "unknown" = list.length
      ? list[0]!.previous === undefined
        ? "unknown"
        : isTrue(list[0]!.previous)
          ? "on"
          : "off"
      : current === undefined
        ? "unknown"
        : isTrue(current)
          ? "on"
          : "off";
    let cursor = since;
    for (const entry of list) {
      const at = Math.max(since, Date.parse(entry.at));
      if (at > cursor) segments.push({ from: cursor, to: at, state });
      state = isTrue(entry.value) ? "on" : "off";
      cursor = at;
    }
    segments.push({ from: cursor, to: now, state });
    const onMs = segments.filter((s) => s.state === "on").reduce((sum, s) => sum + (s.to - s.from), 0);
    return { segments, onMs, switches: list.length, label: (on: boolean) => activeLabel(kind, on) };
  }

  function series(capId: string) {
    const cap = device.capabilities.find((item) => item.id === capId)!;
    const list = changes.filter((entry) => entry.capability === capId);
    const points: { t: number; v: number }[] = [];
    const first = numericOf(list[0]?.previous);
    if (first !== undefined) points.push({ t: since, v: first });
    for (const entry of list) {
      const v = numericOf(entry.value);
      if (v !== undefined) points.push({ t: Date.parse(entry.at), v });
    }
    const current = numericOf(capabilityValue(cap, device.state));
    if (current !== undefined) {
      if (!points.length) points.push({ t: since, v: current });
      points.push({ t: now, v: current });
    }
    const values = points.map((point) => point.v);
    return {
      points,
      min: values.length ? Math.min(...values) : undefined,
      max: values.length ? Math.max(...values) : undefined,
      format: (v: number) => formatCapabilityValue(cap.kind, v),
    };
  }

  function duration(ms: number): string {
    const minutes = Math.round(ms / 60_000);
    if (minutes < 60) return `${minutes} min`;
    const hours = Math.floor(minutes / 60);
    return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  }

  const time = (t: number) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  async function load() {
    try {
      data = await fetchActivity({ deviceId: device.id, limit: 1000 });
      entries = data.items;
      error = "";
    } catch (err) {
      error = err instanceof Error ? err.message : "Could not load history";
    }
  }

  onMount(() => {
    void load();
    const stop = connectEvents((event) => {
      if (event.type === "activity" && event.payload.deviceId === device.id) {
        entries = [event.payload, ...entries];
      }
    });
    const tick = setInterval(() => (now = Date.now()), 30_000);
    return () => {
      stop();
      clearInterval(tick);
    };
  });
</script>

<section class="sec history-sec">
  <div class="sec-head">
    <div>
      <h2>Last {data?.retentionHours ?? 12} hours</h2>
      <p>{entries.length ? `${entries.length} recorded events` : "Recorded by the bridge, also while no browser is open."}</p>
    </div>
    <a class="btn ghost compact" href="/activity?device={encodeURIComponent(device.id)}">All activity</a>
  </div>
  <div class="sec-body">
    {#if error}<p class="error">{error}</p>{/if}

    {#each booleanCaps as cap (cap.id)}
      {@const b = band(cap.id, cap.kind)}
      <div class="timeline">
        <div class="timeline-head">
          <strong>{capabilityLabel(cap.kind)}</strong>
          <span class="muted small">
            {b.label(true)} for {duration(b.onMs)} · {b.switches} change{b.switches === 1 ? "" : "s"}
          </span>
        </div>
        <div class="timeline-band" role="img" aria-label="{capabilityLabel(cap.kind)} over the last hours">
          {#each b.segments as segment, index (index)}
            <span
              data-state={segment.state}
              style:flex-grow={segment.to - segment.from}
              title="{segment.state === 'unknown' ? 'No data' : b.label(segment.state === 'on')} · {time(segment.from)}–{time(segment.to)}"
            ></span>
          {/each}
        </div>
        <div class="timeline-axis muted small"><span>{time(since)}</span><span>Now</span></div>
      </div>
    {/each}

    {#each numericCaps as cap (cap.id)}
      {@const s = series(cap.id)}
      {#if s.points.length}
        <div class="timeline">
          <div class="timeline-head">
            <strong>{capabilityLabel(cap.kind)}</strong>
            <span class="muted small">
              {#if s.min !== undefined && s.max !== undefined && s.min !== s.max}
                {s.format(s.min)} – {s.format(s.max)}
              {:else if s.min !== undefined}
                {s.format(s.min)}, unchanged
              {/if}
            </span>
          </div>
          <Sparkline points={s.points} label={capabilityLabel(cap.kind)} format={s.format} min={Math.min(0, s.min ?? 0)} height={56} />
          <div class="timeline-axis muted small"><span>{time(since)}</span><span>Now</span></div>
        </div>
      {/if}
    {/each}

    {#if entries.length}
      <ol class="event-list compact">
        {#each entries.slice(0, 25) as entry (entry.id)}
          {@const change = changeText(entry)}
          <li data-kind={entry.kind}>
            <time datetime={entry.at}>{clock(entry.at)}</time>
            <div class="event-main"><span class="event-sub">{capabilityLabel(entry.capabilityKind ?? "")}</span></div>
            <span class="event-change">
              {#if change.from}<span class="from">{change.from}</span><span class="arrow" aria-label="to">→</span>{/if}
              <span class="to">{change.to}</span>
            </span>
            <span class="event-origin" data-origin={entry.origin}>{originText(entry)}</span>
          </li>
        {/each}
      </ol>
    {:else if data}
      <p class="quiet">No changes recorded for this device yet.</p>
    {/if}
  </div>
</section>
