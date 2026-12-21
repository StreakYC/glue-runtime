import { assertEquals } from "@std/assert";
import type { WebClient } from "@slack/web-api";
import { Slack } from "./runtime.ts";

function clientWithChannel(token: string, channelName: string, channelId: string): WebClient {
  return {
    token,
    conversations: {
      list: () => Promise.resolve({ ok: true, channels: [{ name: channelName, id: channelId }] }),
    },
  } as unknown as WebClient;
}

Deno.test("getChannelId looks up the channel in the client's own workspace", async () => {
  const slack = new Slack();
  const firstWorkspace = clientWithChannel("token-1", "general", "C111");
  const secondWorkspace = clientWithChannel("token-2", "general", "C222");

  assertEquals(await slack.getChannelId(firstWorkspace, "general"), "C111");
  assertEquals(await slack.getChannelId(secondWorkspace, "general"), "C222");
  assertEquals(await slack.getChannelId(firstWorkspace, "general"), "C111");
});
