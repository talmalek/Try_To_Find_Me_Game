declare module '@pqina/flip' {
  export interface TickValue {
    min: string;
    sec: string;
  }

  export interface TickInstance {
    value: TickValue | string | number;
    destroy?: () => void;
  }

  export interface TickDOM {
    create(element: HTMLElement, options?: { value?: TickValue | string | number }): TickInstance;
    destroy(element: HTMLElement): void;
  }

  const Tick: {
    DOM: TickDOM;
  };

  export default Tick;
}

declare module '@pqina/flip/dist/flip.min.css';
