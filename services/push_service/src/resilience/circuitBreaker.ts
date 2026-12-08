export type CircuitState = "CLOSED" | "OPEN" | "HALF_OPEN";

export class CircuitOpenError extends Error {
  constructor(message = "Circuit breaker is OPEN") {
    super(message);
    this.name = "CircuitOpenError";
  }
}

export interface CircuitBreakerOptions {
  failureThreshold: number;
  cooldownMs: number;
  halfOpenSuccessThreshold: number;
}

export class CircuitBreaker {
  private state: CircuitState = "CLOSED";
  private failureCount = 0;
  private halfOpenSuccesses = 0;
  private nextAttemptAt = 0;

  constructor(
    private readonly name: string,
    private readonly options: CircuitBreakerOptions
  ) {}

  getState(): CircuitState {
    if (this.state === "OPEN" && Date.now() >= this.nextAttemptAt) {
      this.state = "HALF_OPEN";
      this.halfOpenSuccesses = 0;
      console.warn(`[circuit_breaker:${this.name}] transitioning OPEN -> HALF_OPEN`);
    }
    return this.state;
  }

  async execute<T>(fn: () => Promise<T>): Promise<T> {
    const currentState = this.getState();

    if (currentState === "OPEN") {
      throw new CircuitOpenError(`Circuit breaker '${this.name}' is OPEN`);
    }

    try {
      const result = await fn();
      this.onSuccess();
      return result;
    } catch (err) {
      this.onFailure(err);
      throw err;
    }
  }

  private onSuccess(): void {
    if (this.state === "HALF_OPEN") {
      this.halfOpenSuccesses += 1;
      if (this.halfOpenSuccesses >= this.options.halfOpenSuccessThreshold) {
        this.state = "CLOSED";
        this.failureCount = 0;
        this.halfOpenSuccesses = 0;
        console.info(`[circuit_breaker:${this.name}] transitioning HALF_OPEN -> CLOSED`);
      }
      return;
    }

    this.failureCount = 0;
  }

  private onFailure(err: unknown): void {
    const reason = err instanceof Error ? err.message : String(err);

    if (this.state === "HALF_OPEN") {
      this.tripOpen(reason);
      return;
    }

    this.failureCount += 1;
    if (this.failureCount >= this.options.failureThreshold) {
      this.tripOpen(reason);
    }
  }

  private tripOpen(reason: string): void {
    this.state = "OPEN";
    this.nextAttemptAt = Date.now() + this.options.cooldownMs;
    this.halfOpenSuccesses = 0;
    console.error(
      `[circuit_breaker:${this.name}] tripped OPEN for ${this.options.cooldownMs}ms (reason: ${reason})`
    );
  }
}
