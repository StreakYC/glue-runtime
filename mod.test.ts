import { assertEquals } from "@std/assert";
import { glue } from "./mod.ts";
import type { Registrations, TriggerEvent } from "./backendTypes.ts";

Deno.test({
  name: "works",
  // mod.ts doesn't give a way to shut down the server so we need these flags
  sanitizeOps: false,
  sanitizeResources: false,
  fn: async (t) => {
    const freePort = await getFreePort();
    Deno.env.set("GLUE_DEV_PORT", freePort.toString());

    let callCount = 0;
    glue.webhook.onWebhook(() => {
      callCount++;
      console.log("webhook callback");
    });
    glue.debug.registerRawTrigger("internalTest", () => {
      callCount++;
      console.log("debug callback");
    }, { custom: 123 });
    const _testCredentialFetcher = glue.debug.registerRawCredentialFetcher("testAccount", {
      scopes: ["foo"],
    });
    const _delayedTask = glue.tasks.createDelayedTask((event: { value: number }) => {
      callCount++;
      console.log(`delayed task callback: ${event.value}`);
    });
    const secretFetcher = glue.secrets.createSecretFetcher("mySecret", {
      description: "a test secret",
    });
    const firstSecretLoggerStarted = Promise.withResolvers<void>();
    const secondSecretLoggerStarted = Promise.withResolvers<void>();
    glue.debug.registerRawTrigger("secretLogger", async (event) => {
      if ((event as { isFirst: boolean }).isFirst) {
        firstSecretLoggerStarted.resolve();
        await secondSecretLoggerStarted.promise;
      } else {
        secondSecretLoggerStarted.resolve();
      }
      console.log(await secretFetcher.get());
    });

    await Promise.resolve();

    await t.step("getRegisteredTriggers", async () => {
      const response = await fetch(
        `http://127.0.0.1:${freePort}/__glue__/getRegistrations`,
      );
      if (!response.ok) {
        throw new Error(`Failed to fetch: ${response.status}`);
      }
      const body = await response.json() as Registrations;
      assertEquals(body, {
        accountInjections: [
          {
            type: "testAccount",
            label: "2",
            config: { scopes: ["foo"] },
          },
        ],
        triggers: [
          { type: "webhook", label: "0", config: {} },
          { type: "internalTest", label: "1", config: { custom: 123 } },
          { type: "delayedTask", label: "task-0", config: {} },
          { type: "secretLogger", label: "4", config: {} },
        ],
        secretInjections: [
          {
            label: "3",
            config: { name: "mySecret", description: "a test secret" },
          },
        ],
      });
    });

    await t.step("triggerEvent", async () => {
      const response = await fetch(
        `http://127.0.0.1:${freePort}/__glue__/triggerEvent`,
        {
          method: "POST",
          body: JSON.stringify(
            {
              type: "webhook",
              label: "0",
              data: {},
            } satisfies TriggerEvent,
          ),
          headers: { "Content-Type": "application/json" },
        },
      );
      if (!response.ok) {
        throw new Error(`Failed to fetch: ${response.status}`);
      }
      const body = await response.json();
      assertEquals(body, {
        logs: [
          {
            text: "webhook callback\n",
            timestamp: body.logs[0]?.timestamp,
            type: "stdout",
          },
        ],
      });
      assertEquals(callCount, 1);
    });

    await t.step("triggerEvent (debug)", async () => {
      const response = await fetch(
        `http://127.0.0.1:${freePort}/__glue__/triggerEvent`,
        {
          method: "POST",
          body: JSON.stringify(
            {
              type: "internalTest",
              label: "1",
              data: {},
            } satisfies TriggerEvent,
          ),
          headers: { "Content-Type": "application/json" },
        },
      );
      if (!response.ok) {
        throw new Error(`Failed to fetch: ${response.status}`);
      }
      const body = await response.json();
      assertEquals(body, {
        logs: [
          {
            text: "debug callback\n",
            timestamp: body.logs[0]?.timestamp,
            type: "stdout",
          },
        ],
      });
      assertEquals(callCount, 2);
    });

    await t.step("triggerEvent (delayedTask)", async () => {
      const response = await fetch(
        `http://127.0.0.1:${freePort}/__glue__/triggerEvent`,
        {
          method: "POST",
          body: JSON.stringify(
            {
              type: "delayedTask",
              label: "task-0",
              data: { value: 42 },
            } satisfies TriggerEvent,
          ),
          headers: { "Content-Type": "application/json" },
        },
      );
      if (!response.ok) {
        throw new Error(`Failed to fetch: ${response.status}`);
      }
      const body = await response.json();
      assertEquals(body, {
        logs: [
          {
            text: "delayed task callback: 42\n",
            timestamp: body.logs[0]?.timestamp,
            type: "stdout",
          },
        ],
      });
      assertEquals(callCount, 3);
    });

    await t.step("overlapping events each use their own backend credentials", async () => {
      await using backend = Deno.serve(
        { hostname: "127.0.0.1", port: 0, onListen() {} },
        (req) =>
          Response.json({
            value: `${new URL(req.url).pathname} as ${req.headers.get("Authorization")}`,
          }),
      );
      Deno.env.set("GLUE_API_SERVER", `http://127.0.0.1:${backend.addr.port}`);

      const logSecret = async (isFirst: boolean, deploymentId: string, authHeader: string) => {
        const response = await fetch(
          `http://127.0.0.1:${freePort}/__glue__/triggerEvent`,
          {
            method: "POST",
            body: JSON.stringify(
              {
                type: "secretLogger",
                label: "4",
                data: { isFirst },
              } satisfies TriggerEvent,
            ),
            headers: {
              "Content-Type": "application/json",
              "X-Glue-Deployment-Id": deploymentId,
              "X-Glue-API-Auth-Header": authHeader,
            },
          },
        );
        const body = await response.json();
        return body.logs.map((log: { text: string }) => log.text);
      };

      const firstLogs = logSecret(true, "d_first", "first-auth");
      await firstSecretLoggerStarted.promise;
      const secondLogs = logSecret(false, "d_second", "second-auth");

      assertEquals(await firstLogs, [
        "/glueInternal/deployments/d_first/secretInjections/3 as first-auth\n",
      ]);
      assertEquals(await secondLogs, [
        "/glueInternal/deployments/d_second/secretInjections/3 as second-auth\n",
      ]);
    });
  },
});

async function getFreePort(): Promise<number> {
  const server = Deno.serve({
    hostname: "127.0.0.1",
    port: 0,
    handler: () => Response.error(),
  });
  await server.shutdown();
  return server.addr.port;
}
