"use client";

import { LazyMotion, MotionConfig, domAnimation, m } from "framer-motion";

const NATURAL_EASE = [0.22, 1, 0.36, 1];

export function MotionProvider({ children }) {
  return (
    <LazyMotion features={domAnimation}>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

export function FadeIn({
  children,
  className = "",
  delay = 0,
  y = 18,
  duration = 0.55,
}) {
  return (
    <m.div
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={{ duration, delay, ease: NATURAL_EASE }}
      className={className}
    >
      {children}
    </m.div>
  );
}

export function HeroReveal({ children, className = "", delay = 0, y = 16 }) {
  return (
    <m.div
      initial={{ opacity: 0, y }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, delay, ease: NATURAL_EASE }}
      className={className}
    >
      {children}
    </m.div>
  );
}

export function StaggerGrid({ children, className = "", stagger = 0.06 }) {
  return (
    <m.div
      initial="hidden"
      whileInView="visible"
      viewport={{ once: true, amount: "some" }}
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: stagger },
        },
      }}
      className={className}
    >
      {children}
    </m.div>
  );
}

export function StaggerItem({ children, className = "" }) {
  return (
    <m.div
      variants={{
        hidden: { opacity: 0, y: 16 },
        visible: {
          opacity: 1,
          y: 0,
          transition: { duration: 0.5, ease: NATURAL_EASE },
        },
      }}
      className={className}
    >
      {children}
    </m.div>
  );
}

