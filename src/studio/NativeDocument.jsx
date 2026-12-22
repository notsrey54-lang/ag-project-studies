import { DocxEditor } from '@betteroffice/docx-react';
import '@betteroffice/docx-react/styles.css';

export default function NativeDocument(props) {
  return <DocxEditor {...props} mode="editing" showRuler showFileOpen={false} />;
}
