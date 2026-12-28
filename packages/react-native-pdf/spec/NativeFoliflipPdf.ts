import { TurboModuleRegistry, type CodegenTypes, type TurboModule } from 'react-native';

export interface Spec extends TurboModule {
  /** The id is chosen here, so that close() also stops a file that is still opening. A timeout of 0 waits forever. */
  open(id: string, file: string, password: string | null, timeout: number): Promise<{ pageCount: number; width: number; height: number }>;
  /** Ends when what was being drawn is done and the memory is free. */
  close(id: string): Promise<void>;
  readonly onProgress: CodegenTypes.EventEmitter<{ id: string; loaded: number; total: number }>;
}

export default TurboModuleRegistry.getEnforcing<Spec>('FoliflipPdf');
