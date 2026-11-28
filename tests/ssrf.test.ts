import { describe, expect, it } from "vitest";
import { assertPublicUrl, isPrivateAddress } from "@/server/net/ssrf";

describe("guarda SSRF", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.9", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1"])(
    "bloqueia %s",
    (ip) => expect(isPrivateAddress(ip)).toBe(true),
  );
  it.each(["8.8.8.8", "1.1.1.1", "2606:4700::1111"])("permite %s", (ip) => expect(isPrivateAddress(ip)).toBe(false));

  it("rejeita localhost, metadata da nuvem e esquemas não-http", async () => {
    await expect(assertPublicUrl("http://localhost:3000/mcp")).rejects.toThrow();
    await expect(assertPublicUrl("http://169.254.169.254/latest")).rejects.toThrow();
    await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow();
    await expect(assertPublicUrl("http://user:pass@example.com")).rejects.toThrow();
  });
});
