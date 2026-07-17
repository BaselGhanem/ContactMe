import QRCode from "https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm";

export const renderQr = async (container, value, options = {}) => {
  container.innerHTML = ``;
  const canvas = document.createElement(`canvas`);
  await QRCode.toCanvas(canvas, value, {
    width: options.width || 320,
    margin: 4,
    errorCorrectionLevel: `H`,
    color: { dark: options.color || `#073f42`, light: `#ffffff` }
  });
  container.append(canvas);
  return canvas;
};

export const downloadQr = (canvas, filename = `contactme-qr.png`) => {
  const anchor = document.createElement(`a`);
  anchor.href = canvas.toDataURL(`image/png`, 1);
  anchor.download = filename;
  anchor.click();
};

