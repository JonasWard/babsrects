/** Safari on iPhone, iPad and Vision Pro */
export const supportsQuickLook = () => {
  const a = document.createElement('a');
  return !!a.relList?.supports?.('ar');
};

/** opens the AR viewer of Apple itself */
export const openQuickLook = (usdz: Uint8Array<ArrayBuffer>) => {
  const url = URL.createObjectURL(new Blob([usdz], { type: 'model/vnd.usdz+zip' }));
  const a = document.createElement('a');
  a.rel = 'ar';
  a.href = url;
  a.download = 'shape.usdz';
  // Safari only treats it as AR when there is an image inside of the link
  a.appendChild(document.createElement('img'));
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // the viewer reads the file after this page has gone to the background
  setTimeout(() => URL.revokeObjectURL(url), 120000);
};
