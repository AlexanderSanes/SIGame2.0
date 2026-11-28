const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

async function readPhoto(file) {
  const bytes = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const header = String.fromCharCode(...bytes);
  let type;
  if (header.startsWith('\xff\xd8\xff')) type = 'image/jpeg';
  else if (header.startsWith('\x89PNG\r\n\x1a\n')) type = 'image/png';
  else if (header.startsWith('RIFF') && header.slice(8) === 'WEBP') type = 'image/webp';
  else if (header.slice(4, 8) === 'ftyp' && ['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(header.slice(8))) {
    type = 'image/heic';
  } else throw new Error('Выберите фото в формате JPEG, PNG, WebP или HEIC.');

  // Камера может вернуть файл без MIME-типа. data: разрешён политикой страницы.
  const dataUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('Не удалось прочитать файл фотографии.'));
    reader.readAsDataURL(file.slice(0, file.size, type));
  });
  const image = new Image();
  image.src = dataUrl;
  try {
    await image.decode();
  } catch {
    throw new Error(type === 'image/heic'
      ? 'Браузер не смог открыть фото HEIC. Попробуйте JPEG или PNG.'
      : 'Не удалось открыть фото. Попробуйте сделать снимок заново или выбрать другое фото.');
  }
  return image;
}

export function initAvatarCrop(joinButton, error) {
  const $ = (id) => document.getElementById(id);
  const input = $('avatar-input');
  const choose = $('avatar-choose');
  const edit = $('avatar-edit');
  const dialog = $('avatar-crop');
  const stage = $('avatar-stage');
  const zoom = $('avatar-zoom');
  const canvas = $('avatar-crop-canvas');
  const preview = $('avatar-canvas').getContext('2d');
  const ctx = canvas.getContext('2d', { alpha: false });
  const side = canvas.width;
  let avatar = null;
  let selectedCrop = null;
  let draft = null;
  let drag = null;

  function draw() {
    const { image, scale } = draft;
    const factor = side * scale / Math.min(image.naturalWidth, image.naturalHeight);
    const width = Math.max(side, image.naturalWidth * factor);
    const height = Math.max(side, image.naturalHeight * factor);
    const xLimit = (width - side) / 2;
    const yLimit = (height - side) / 2;
    draft.x = Math.max(-xLimit, Math.min(xLimit, draft.x));
    draft.y = Math.max(-yLimit, Math.min(yLimit, draft.y));
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, side, side);
    ctx.drawImage(image, draft.x - xLimit, draft.y - yLimit, width, height);
  }

  function open(crop) {
    draft = { ...crop };
    zoom.value = draft.scale;
    draw();
    dialog.showModal();
  }

  choose.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const file = input.files[0];
    input.value = '';
    if (!file || joinButton.disabled || dialog.open) return;
    error.textContent = '';
    if (file.size > MAX_PHOTO_BYTES) {
      error.textContent = 'Фото должно быть не больше 5 МБ.';
      return;
    }
    choose.disabled = edit.disabled = joinButton.disabled = true;
    try {
      const image = await readPhoto(file);
      open({ image, x: 0, y: 0, scale: 1 });
    } catch (err) {
      error.textContent = err.message;
    } finally {
      choose.disabled = edit.disabled = joinButton.disabled = false;
    }
  });
  edit.addEventListener('click', () => open(selectedCrop));
  $('avatar-cancel').addEventListener('click', () => dialog.close());
  $('avatar-apply').addEventListener('click', () => {
    avatar = canvas.toDataURL('image/jpeg', 0.85);
    preview.drawImage(canvas, 0, 0);
    selectedCrop = draft;
    edit.hidden = false;
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    draft = null;
    drag = null;
  });
  zoom.addEventListener('input', () => {
    const scale = Number(zoom.value);
    draft.x *= scale / draft.scale;
    draft.y *= scale / draft.scale;
    draft.scale = scale;
    draw();
  });

  stage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || drag) return;
    stage.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  stage.addEventListener('pointermove', (event) => {
    if (event.pointerId !== drag?.id) return;
    const ratio = side / stage.getBoundingClientRect().width;
    draft.x += (event.clientX - drag.x) * ratio;
    draft.y += (event.clientY - drag.y) * ratio;
    drag.x = event.clientX;
    drag.y = event.clientY;
    draw();
  });
  stage.addEventListener('lostpointercapture', (event) => {
    if (event.pointerId === drag?.id) drag = null;
  });
  const arrows = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] };
  stage.addEventListener('keydown', (event) => {
    const delta = arrows[event.key];
    if (!delta) return;
    event.preventDefault();
    draft.x += delta[0];
    draft.y += delta[1];
    draw();
  });

  return {
    getAvatar: () => avatar,
    releaseSource() {
      selectedCrop = null;
      edit.hidden = true;
    },
  };
}
