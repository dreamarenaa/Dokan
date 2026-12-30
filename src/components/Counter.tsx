import React, { useEffect, useState } from 'react';
import { motion, useSpring, useTransform, animate } from 'motion/react';

interface CounterProps {
  value: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
  minWidth?: string;
}

export const Counter: React.FC<CounterProps> = ({ 
  value, 
  duration = 2, 
  prefix = '', 
  suffix = '', 
  className = '',
  minWidth
}) => {
  const [displayValue, setDisplayValue] = useState(0);

  useEffect(() => {
    const controls = animate(0, value, {
      duration,
      onUpdate(value) {
        setDisplayValue(value);
      },
      ease: "easeOut",
    });

    return () => controls.stop();
  }, [value, duration]);

  return (
    <span 
      className={`inline-block tabular-nums mono-data ${minWidth ? 'text-center' : ''} ${className}`}
      style={{ fontVariantNumeric: 'tabular-nums', minWidth }}
    >
      {prefix}
      {displayValue.toLocaleString(undefined, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })}
      {suffix}
    </span>
  );
};
