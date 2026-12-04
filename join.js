"use strict";
const localOnly = ["localhost", "[::1]"].includes(location.hostname) || location.hostname.startsWith("127.");
const tip = document.querySelector("#tip");
const tipKo = document.querySelector("#tip-ko");
if (localOnly) {
  tip.textContent = "Use the button below to start on this device.";
  tipKo.textContent = "이 기기에서 시작하려면 아래 버튼을 눌러 주세요.";
} else {
  tip.textContent = location.protocol === "https:"
    ? "Scan with your phone camera."
    : "Connect to the booth Wi-Fi, then scan with your phone camera.";
  tipKo.textContent = location.protocol === "https:"
    ? "휴대폰 카메라로 QR 코드를 스캔해 주세요."
    : "부스 Wi-Fi에 연결한 뒤 휴대폰 카메라로 QR 코드를 스캔해 주세요.";
  new QRCode(document.querySelector("#qr"), {text: location.origin + "/", width: 224, height: 224});
}
