"use client";

import { useEffect, useRef } from "react";
import { forgetLearner } from "../forget-learner";

export function Goodbye() {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    forgetLearner();
    heading.current!.focus();
  }, []);
  return (
    <h1 ref={heading} tabIndex={-1}>
      Your account is deleted
    </h1>
  );
}
