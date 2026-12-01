import { StatusTag, type StatusTone } from '../../../components/ui/StatusTag';
import { aiResultLabels } from '../constants';
import type { AiResult } from '../types';

const tones: Record<AiResult, StatusTone> = { match: 'ok', suspected: 'warn', unreadable: 'caution' };

export function AiResultTag({ result }: { result: AiResult }) {
  return <StatusTag tone={tones[result]}>AI {aiResultLabels[result]}</StatusTag>;
}
