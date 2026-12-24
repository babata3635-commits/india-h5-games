"use client";
/** 设备摘要（防刷用：邀请双方是不是同一台设备、每台设备用用户名建了几个号）。只发摘要，不发游客账号的设备 ID 原文。 */
export async function deviceDigest(): Promise<string | undefined> {
  try {
    const id = localStorage.getItem("k24_device_id");
    if (!id || !crypto.subtle) return undefined;
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`k24dev|${id}`));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined;
  }
}
