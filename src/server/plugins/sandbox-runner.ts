import vm from 'node:vm';

export interface SandboxExecutionResult {
  ok: boolean;
  output: unknown;
  logs: Array<{ level: string; message: string }>;
  emittedEvents: Array<{ eventName: string; payload: Record<string, unknown> }>;
  durationMs: number;
  error?: string;
}

function nullProtoFreeze<T extends Record<string, unknown>>(obj: T): T {
  const clean = Object.create(null) as T;
  Object.assign(clean, obj);
  return Object.freeze(clean);
}

export async function runPluginHookInSandbox(params: {
  pluginId: string;
  version: string;
  institutionId: string;
  entrySource: string;
  declaredPermissions: string[];
  hookName: string;
  payload?: Record<string, unknown>;
  configJson?: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<SandboxExecutionResult> {
  const started = Date.now();
  const logs: Array<{ level: string; message: string }> = [];
  const emittedEvents: Array<{ eventName: string; payload: Record<string, unknown> }> = [];
  const permSet = new Set(params.declaredPermissions);
  const timeoutMs = Math.min(1000, Math.max(50, params.timeoutMs ?? 400));

  const safeConfig: Record<string, unknown> = permSet.has('config.read')
    ? JSON.parse(JSON.stringify(params.configJson ?? {}))
    : {};

  const sdk = nullProtoFreeze({
    plugin: nullProtoFreeze({
      id: params.pluginId,
      version: params.version,
      institutionId: params.institutionId,
    }),
    config: nullProtoFreeze(safeConfig),
    logger: nullProtoFreeze({
      info: (msg: unknown) => {
        if (logs.length < 50) logs.push({ level: 'info', message: String(msg).slice(0, 500) });
      },
      warn: (msg: unknown) => {
        if (logs.length < 50) logs.push({ level: 'warn', message: String(msg).slice(0, 500) });
      },
      error: (msg: unknown) => {
        if (logs.length < 50) logs.push({ level: 'error', message: String(msg).slice(0, 500) });
      },
    }),
    emitEvent: (eventName: string, data: Record<string, unknown> = {}) => {
      if (!permSet.has('analytics.write') && !permSet.has('webhooks.outbound')) {
        throw new Error('Permission denied: analytics.write or webhooks.outbound is required.');
      }
      if (emittedEvents.length < 20) {
        emittedEvents.push({
          eventName: String(eventName).slice(0, 120),
          payload: JSON.parse(JSON.stringify(data)),
        });
      }
    },
  });

  const safePayload = params.payload ? JSON.parse(JSON.stringify(params.payload)) : {};
  const moduleObj = { exports: {} as Record<string, unknown> };
  const sandboxGlobals = {
    module: moduleObj,
    exports: moduleObj.exports,
    acedra: sdk,
    __acedraHookName: params.hookName,
    __acedraPayload: safePayload,
    console: sdk.logger,
    // Explicitly shadow dangerous host globals
    process: undefined,
    require: undefined,
    global: undefined,
    globalThis: undefined,
    Buffer: undefined,
    fetch: undefined,
  };

  try {
    const context = vm.createContext(sandboxGlobals, {
      name: `acedra-plugin:${params.pluginId}`,
      codeGeneration: { strings: false, wasm: false },
    });

    const script = new vm.Script(params.entrySource, {
      filename: `${params.pluginId}.js`,
    });
    script.runInContext(context, { timeout: timeoutMs });

    const exported =
      moduleObj.exports && typeof moduleObj.exports === 'object'
        ? moduleObj.exports
        : (sandboxGlobals.exports as Record<string, unknown>);

    const hookFn = exported?.[params.hookName];
    if (typeof hookFn !== 'function') {
      return {
        ok: false,
        output: null,
        logs,
        emittedEvents,
        durationMs: Date.now() - started,
        error: `Hook "${params.hookName}" is not exported by plugin entry module.`,
      };
    }

    const invokeScript = new vm.Script(
      `(() => {
        const exp = (module && module.exports && typeof module.exports === 'object') ? module.exports : exports;
        return exp[__acedraHookName](acedra, __acedraPayload);
      })()`,
      { filename: `${params.pluginId}:invoke` },
    );
    const rawResult = invokeScript.runInContext(context, { timeout: timeoutMs });
    const result = await Promise.race([
      Promise.resolve(rawResult),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Sandbox hook timeout')), timeoutMs)),
    ]);

    return {
      ok: true,
      output: result !== undefined ? JSON.parse(JSON.stringify(result)) : null,
      logs,
      emittedEvents,
      durationMs: Date.now() - started,
    };
  } catch (err) {
    return {
      ok: false,
      output: null,
      logs,
      emittedEvents,
      durationMs: Date.now() - started,
      error: err instanceof Error ? err.message : 'Sandbox execution failed',
    };
  }
}
