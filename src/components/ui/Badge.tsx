import React from 'react';
import { StatusText, type StatusTone } from './primitives';

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: React.ReactNode;
  tone?: StatusTone;
  className?: string;
}) {
  return (
    <StatusText tone={tone} className={className}>
      {children}
    </StatusText>
  );
}
