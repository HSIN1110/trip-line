// Handing something to another app: the phone's share menu, or a copy or download on a computer.
import { $dialog, h, onPhone, openSheet, toast } from './ui.js';

export async function send({ title, text, url, copied = '已複製，可以貼到 LINE 或其他地方。', keep = false }) {
  if (onPhone() && navigator.share) {
    try {
      await navigator.share({ title, ...(text && { text }), ...(url && { url }) });
      return;
    } catch (error) {
      if (error.name === 'AbortError') return; // The user closed the share menu.
    }
  }
  const content = [text, url].filter(Boolean).join('\n');
  try {
    await navigator.clipboard.writeText(content);
    if ($dialog.open && !keep) $dialog.close();
    toast(copied);
  } catch {
    const box = h('textarea', { value: content, rows: 6, readOnly: true, 'aria-label': '要複製的內容', onfocus: () => box.select() });
    openSheet('複製這段文字', [h('p', {}, '這個瀏覽器不能自動複製，請長按選取後複製。'), box]);
  }
}

// Resolves to false when the user closed the share menu, so nothing was kept.
export const saveFile = (name, type, text) => saveBlob(name, new Blob([text], { type }));
export async function saveBlob(name, blob) {
  const file = new File([blob], name, { type: blob.type });
  // iPhones offer "Save to Files" and the calendar in the share menu; browsers that cannot share the file download it.
  if (onPhone() && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (error) {
      if (error.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast(`「${name}」在「下載」資料夾裡。`);
  return true;
}
