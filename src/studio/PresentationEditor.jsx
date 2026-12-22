import { PptxEditor } from '@betteroffice/pptx-react';
import { resolveMetricCompatFace } from '@betteroffice/fonts';

const fonts = ['Arial','Calibri','Times New Roman','Courier New'].flatMap(family =>
  [[false,false],[true,false],[false,true],[true,true]]
    .map(([bold,italic]) => resolveMetricCompatFace(family,bold,italic))
    .filter(Boolean).map(face => ({face})));
const hiddenCommands = ['exportPng','save'];

export default function PresentationEditor(props) {
  return <PptxEditor {...props} fonts={fonts} hiddenToolbarCommands={hiddenCommands} />;
}
