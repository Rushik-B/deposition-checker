import { DepositionChecker } from '@/components/deposition-checker';
import {
  SAMPLE_TRANSCRIPT_A,
  SAMPLE_TRANSCRIPT_B,
} from '@/lib/example-transcripts';

export default function Page() {
  return (
    <main className="min-h-screen w-full">
      <DepositionChecker
        initialTranscriptA={SAMPLE_TRANSCRIPT_A}
        initialTranscriptB={SAMPLE_TRANSCRIPT_B}
      />
    </main>
  );
}
