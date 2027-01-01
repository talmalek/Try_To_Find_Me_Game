declare module '@pqina/flip' {
  export type TickValue =
    | { m1: string; m2: string; s1: string; s2: string }
    | string
    | number;

  export interface TickInstance {
    value: TickValue;
    destroy?: () => void;
  }

  export interface TickDOM {
    create(element: HTMLElement, options?: { value?: TickValue }): TickInstance;
    destroy(element: HTMLElement): void;
  }

  const Tick: {
    DOM: TickDOM;
  };

  export default Tick;
}

declare module '@pqina/flip/dist/flip.min.css';
