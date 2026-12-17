(() => {
  const btn = document.getElementById("scan"),
    out = document.querySelector("#feedback"),
    video = document.querySelector("video"),
    field = document.querySelector('[name="lookup"]');
  const canvas = document.createElement("canvas"),
    ctx = canvas.getContext("2d", { willReadFrequently: true });
  let stream;
  function stop() {
    stream?.getTracks().forEach((t) => {
      t.stop();
    });
    stream = null;
    video.hidden = true;
    btn.textContent = "Scan QR ticket";
  }
  function scan() {
    if (!stream) return;
    if (video.videoWidth) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      ctx.drawImage(video, 0, 0);
      const result = jsQR(
        ctx.getImageData(0, 0, canvas.width, canvas.height).data,
        canvas.width,
        canvas.height,
      );
      if (result) {
        field.value = result.data;
        out.textContent = "Ticket read. Check in to validate.";
        stop();
        return;
      }
    }
    setTimeout(scan, 180);
  }
  btn.onclick = async () => {
    if (stream) return stop();
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
      });
      video.srcObject = stream;
      video.hidden = false;
      await video.play();
      btn.textContent = "Stop camera";
      scan();
    } catch {
      stop();
      out.textContent = "Camera unavailable. Enter the roll number.";
    }
  };
  window.addEventListener("pagehide", stop);
})();
