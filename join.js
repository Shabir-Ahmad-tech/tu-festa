"use strict";
const localOnly = ["localhost", "[::1]"].includes(location.hostname) || location.hostname.startsWith("127.");
const tip = document.querySelector("#tip");
if (localOnly) {
  tip.textContent = "This session runs on the booth laptop. Open CYBERGUARD below to start here. 이 세션은 행사장 노트북에서 실행됩니다. 아래 링크로 시작하세요.";
} else {
  tip.textContent = location.protocol === "https:"
    ? "Scan to open the app. QR 코드를 스캔하세요."
    : "Join the booth Wi-Fi, then scan. 행사장 Wi-Fi 연결 후 스캔하세요.";
  new QRCode(document.querySelector("#qr"), {text: location.origin + "/", width: 224, height: 224});
  document.querySelector("#target").textContent = location.origin;
}
