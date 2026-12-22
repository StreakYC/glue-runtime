import { assertEquals } from "@std/assert";
import type { WebClient } from "@slack/web-api";
import { Slack } from "./runtime.ts";

function workspaceWithChannel(token: string, channelName: string, channelId: string) {
  const workspace = {
    listCalls: 0,
    newClient: () =>
      ({
        token,
        conversations: {
          list: () => {
            workspace.listCalls++;
            return Promise.resolve({ ok: true, channels: [{ name: channelName, id: channelId }] });
          },
        },
      }) as unknown as WebClient,
  };
  return workspace;
}

Deno.test("getChannelId caches channel IDs separately for each token", async () => {
  const slack = new Slack();
  const first = workspaceWithChannel("token-1", "general", "C111");
  const second = workspaceWithChannel("token-2", "general", "C222");

  assertEquals(await slack.getChannelId(first.newClient(), "general"), "C111");
  assertEquals(await slack.getChannelId(second.newClient(), "general"), "C222");
  // sendMessageAsBot makes a new client for every message, so the cache must
  // be shared between clients that have the same token.
  assertEquals(await slack.getChannelId(first.newClient(), "general"), "C111");
  assertEquals(await slack.getChannelId(second.newClient(), "general"), "C222");

  assertEquals(first.listCalls, 1);
  assertEquals(second.listCalls, 1);
});
