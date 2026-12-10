import QRCode from "qrcode";
const load = (src: string) => new Promise<HTMLImageElement>((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = src; });

export async function qrCanvas(url: string, size: number) {
  const c = document.createElement("canvas");
  await QRCode.toCanvas(c, url, { width: size, margin: 4, errorCorrectionLevel: "Q", color: { dark: "#3B262B", light: "#FFFFFF" } });
  return c;
}
/** A4 sign at 300 dpi (2480×3508). */
export async function sign(url: string) {
  const W = 2480, H = 3508, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d")!;
  await Promise.all(['500 100px "Cormorant Garamond"', '600 100px "Cormorant Garamond"', 'italic 500 100px "Cormorant Garamond"'].map((f) => document.fonts.load(f)).concat(document.fonts.load('500 60px "IBM Plex Sans Thai"', "กขค")));
  const [top, bot] = await Promise.all([load("/flora-top.webp"), load("/flora-bottom.webp")]);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#FFFDF9"); g.addColorStop(1, "#F4DDD9"); x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.drawImage(top, W - 1420, 0, 1420, 1164); x.drawImage(bot, 0, H - 900, 1000, 900);
  x.strokeStyle = "#C9A96B"; x.lineWidth = 6; x.strokeRect(80, 80, W - 160, H - 160);
  x.fillStyle = "#8A6A32"; x.font = '500 84px "Cormorant Garamond"'; x.fillText("12 December 2026", 200, 700);
  x.fillStyle = "#8E5560"; x.font = '500 330px "Cormorant Garamond"'; x.fillText("PALM", 185, 1000);
  x.font = '500 330px "Cormorant Garamond"'; x.fillText("TOEY", 420, 1290);
  x.fillStyle = "#B8965A"; x.font = 'italic 500 240px "Cormorant Garamond"'; x.fillText("&", 195, 1275);
  x.textAlign = "center"; x.fillStyle = "#463036"; x.font = '500 124px "Cormorant Garamond"'; x.fillText("Find the Real Bride & Groom", W / 2, 1440);
  x.font = '500 68px "IBM Plex Sans Thai"'; x.fillText("สแกนเพื่อตามหาเจ้าบ่าวเจ้าสาวตัวจริง", W / 2, 1560);
  const S = 1120, X = (W - S) / 2, Y = 1680;
  x.fillStyle = "#C9A96B"; x.beginPath(); x.roundRect(X - 34, Y - 34, S + 68, S + 68, 60); x.fill();
  x.fillStyle = "#fff"; x.beginPath(); x.roundRect(X - 20, Y - 20, S + 40, S + 40, 50); x.fill();
  x.imageSmoothingEnabled = false; x.drawImage(await qrCanvas(url, S), X, Y, S, S); x.imageSmoothingEnabled = true;
  x.fillStyle = "#8E5560"; x.beginPath(); x.roundRect(W / 2 - 560, 2900, 1120, 210, 105); x.fill();
  x.fillStyle = "#FFF8F0"; x.font = '600 130px "Cormorant Garamond"'; x.fillText("SCAN TO PLAY", W / 2, 3047);
  return c;
}
/** One-page A4 PDF holding the sign as a JPEG. */
export async function pdf(c: HTMLCanvasElement) {
  const jpg = new Uint8Array(await (await new Promise<Blob>((r) => c.toBlob((b) => r(b!), "image/jpeg", 0.93))).arrayBuffer());
  const enc = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = []; let len = 0;
  const put = (d: string | Uint8Array) => { const b = typeof d === "string" ? enc.encode(d) : d; parts.push(b); len += b.length; };
  const obj = (n: number, s: string) => { at[n] = len; put(`${n} 0 obj\n${s}\nendobj\n`); };
  put("%PDF-1.4\n"); const body = "q 595.28 0 0 841.89 0 0 cm /I Do Q";
  obj(1, "<</Type/Catalog/Pages 2 0 R>>"); obj(2, "<</Type/Pages/Kids[3 0 R]/Count 1>>");
  obj(3, "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595.28 841.89]/Resources<</XObject<</I 4 0 R>>>>/Contents 5 0 R>>");
  at[4] = len; put(`4 0 obj\n<</Type/XObject/Subtype/Image/Width ${c.width}/Height ${c.height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>\nstream\n`); put(jpg); put("\nendstream\nendobj\n");
  obj(5, `<</Length ${body.length}>>\nstream\n${body}\nendstream`);
  const xref = len; put(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => String(at[n]).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<</Size 6/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
