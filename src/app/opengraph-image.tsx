import { ImageResponse } from 'next/og';

export const alt = 'Deposition Contradiction Detector';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '56px',
          background:
            'linear-gradient(135deg, rgb(248, 243, 235) 0%, rgb(236, 229, 214) 100%)',
          color: 'rgb(17, 24, 39)',
          fontFamily: 'system-ui',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: '12px',
            fontSize: 24,
            letterSpacing: '0.18em',
            textTransform: 'uppercase',
            color: 'rgb(89, 97, 113)',
          }}
        >
          <span>Take-home</span>
          <span>Deterministic scoring</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
              fontSize: 84,
              fontWeight: 700,
              lineHeight: 0.95,
            }}
          >
            <span>Deposition</span>
            <span>Contradiction</span>
            <span>Detector</span>
          </div>
          <div style={{ fontSize: 30, maxWidth: 860, color: 'rgb(59, 70, 88)' }}>
            Structured claim extraction, contradiction classification, and fully
            explainable confidence scoring.
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            gap: '18px',
            fontSize: 28,
          }}
        >
          <div
            style={{
              padding: '14px 20px',
              borderRadius: 999,
              background: 'rgba(180, 35, 24, 0.12)',
              color: 'rgb(180, 35, 24)',
            }}
          >
            DIRECT
          </div>
          <div
            style={{
              padding: '14px 20px',
              borderRadius: 999,
              background: 'rgba(181, 71, 8, 0.12)',
              color: 'rgb(181, 71, 8)',
            }}
          >
            INFERENTIAL
          </div>
          <div
            style={{
              padding: '14px 20px',
              borderRadius: 999,
              background: 'rgba(71, 84, 103, 0.12)',
              color: 'rgb(71, 84, 103)',
            }}
          >
            FALSE_POSITIVE
          </div>
        </div>
      </div>
    ),
    size,
  );
}
