import { codegenNativeComponent, type CodegenTypes, type HostComponent, type ViewProps } from 'react-native';

export interface NativeProps extends ViewProps {
  file?: string;
  pageIndex?: CodegenTypes.Int32;
  /** The open pages are drawn first. */
  open?: boolean;
  /** Draws it larger, for the zoom, and does not read its words. */
  enlarged?: boolean;
  /** The size of the page, in points of the file. */
  onDrawn?: CodegenTypes.DirectEventHandler<Readonly<{ width: CodegenTypes.Double; height: CodegenTypes.Double }>>;
  /** After the picture. The links are the JSON of a list of NativeLink. */
  onRead?: CodegenTypes.DirectEventHandler<Readonly<{ words: string; links: string }>>;
  onFailed?: CodegenTypes.DirectEventHandler<Readonly<{ reason: string; message: string }>>;
}

export default codegenNativeComponent<NativeProps>('FoliflipPdfPage') as HostComponent<NativeProps>;
