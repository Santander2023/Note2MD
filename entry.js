import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Browser } from '@capacitor/browser';
import { StatusBar, Style } from '@capacitor/status-bar';
import TurndownService from 'turndown';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { createWorker } from 'tesseract.js';
import { jsPDF } from 'jspdf';
import { Document, Paragraph, HeadingLevel, Packer } from 'docx';

window.TurndownService = TurndownService;
window.marked = marked;
window.DOMPurify = DOMPurify;
window.Note2MDOCR = { createWorker };
window.Note2MDPDF = jsPDF;
window.Note2MDDOCX = { Document, Paragraph, HeadingLevel, Packer };

if (window.Capacitor?.isNativePlatform?.()) {
  StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
  StatusBar.setStyle({ style: Style.Light }).catch(() => {});
  StatusBar.setBackgroundColor({ color: '#fffefa' }).catch(() => {});
  StatusBar.show().catch(() => {});
}

window.Note2MDNative = {
  async openExternal(url) { await Browser.open({ url, presentationStyle: 'popover' }); },
  async saveAndShareDocx(fileName, base64) {
    const result = await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache });
    await Share.share({ title: 'Documento Word de Note2MD', text: 'Documento exportado desde Note2MD.', files: [result.uri], dialogTitle: 'Guardar o compartir documento Word' });
  },
  async saveAndSharePdf(fileName, base64) {
    const result = await Filesystem.writeFile({ path: fileName, data: base64, directory: Directory.Cache });
    await Share.share({ title: 'PDF de Note2MD', text: 'Documento exportado desde Note2MD.', files: [result.uri], dialogTitle: 'Guardar o compartir PDF' });
  },
  async saveAndShareText(fileName, content) {
    const result = await Filesystem.writeFile({
      path: fileName,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8
    });
    await Share.share({
      title: 'Respaldo de Note2MD',
      text: 'Guarda este archivo para conservar una copia de tus notas.',
      files: [result.uri],
      dialogTitle: 'Guardar respaldo de Note2MD'
    });
  }
};

await import('./app.js');
