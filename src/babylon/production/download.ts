export const download = (data: BlobPart, name: string) => {
  const url = URL.createObjectURL(new Blob([data], { type: 'application/octet-stream' }));
  const element = document.createElement('a');
  element.href = url;
  element.download = name;
  document.body.appendChild(element);
  element.click();
  element.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};
