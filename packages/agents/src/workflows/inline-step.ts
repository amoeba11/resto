import type { Step } from "./ordering";

type WaitOptions = Parameters<Step["waitForEvent"]>[1];

/**
 * Runs workflow handlers in-process, for tests and the demo script. Steps execute immediately,
 * results pass through JSON exactly as they do under Inngest, sleeps move a shared clock, and
 * waits are answered by `answer` (return null to simulate a timeout).
 */
export class InlineStep implements Step {
  readonly log: string[] = [];
  readonly sent: { name: string; data: Record<string, unknown> }[] = [];

  constructor(
    private readonly options: {
      clock: { now: Date };
      answer?: (
        id: string,
        opts: WaitOptions,
      ) =>
        | Promise<{ data: Record<string, unknown> } | null>
        | { data: Record<string, unknown> }
        | null;
    },
  ) {}

  async run<T>(id: string, fn: () => Promise<T>): Promise<unknown> {
    this.log.push(`run ${id}`);
    const value = await fn();
    return value === undefined ? null : JSON.parse(JSON.stringify(value));
  }

  async waitForEvent(id: string, opts: WaitOptions) {
    this.log.push(`wait ${id}`);
    return (await this.options.answer?.(id, opts)) ?? null;
  }

  async sleepUntil(id: string, until: Date | string) {
    this.log.push(`sleep ${id}`);
    const target = new Date(until);
    if (target > this.options.clock.now) this.options.clock.now = target;
  }

  async sendEvent(id: string, events: { name: string; data: Record<string, unknown> }[]) {
    this.log.push(`send ${id}`);
    this.sent.push(...events);
    return { ids: events.map((_, i) => `${id}-${i}`) };
  }
}
