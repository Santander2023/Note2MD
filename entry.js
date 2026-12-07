import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Browser } from '@capacitor/browser';
import { StatusBar, Style } from '@capacitor/status-bar';
import { LocalNotifications } from '@capacitor/local-notifications';
import { registerPlugin } from '@capacitor/core';
const Note2MDWidget = registerPlugin('Note2MDWidget');
window.Note2MDWidget = Note2MDWidget;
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
  async notifyUpdateAvailable(versionName) {
    let permission = await LocalNotifications.checkPermissions();
    if (permission.display !== 'granted') permission = await LocalNotifications.requestPermissions();
    if (permission.display !== 'granted') return false;
    await LocalNotifications.schedule({ notifications: [{
      id: 20261207,
      title: 'Note2MD tiene una actualización',
      body: versionName + ' está disponible. Abre Note2MD y entra en Configuración > Actualizaciones para instalarla.',
      schedule: { at: new Date(Date.now() + 800) },
    }] });
    return true;
  },
  async scheduleNoteReminder(id, title, at) {
    let permission = await LocalNotifications.checkPermissions();
    if (permission.display !== 'granted') permission = await LocalNotifications.requestPermissions();
    if (permission.display !== 'granted') throw new Error('Permiso de notificaciones denegado');
    await LocalNotifications.schedule({ notifications: [{ id, title: 'Recordatorio: ' + title, body: 'Es hora de revisar tu nota en Note2MD.', schedule: { at: new Date(at) } }] });
  },
  async cancelNoteReminder(id) { await LocalNotifications.cancel({ notifications: [{ id }] }); },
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
