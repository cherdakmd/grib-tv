// Минимальные типы для onnxruntime-node: в пакете 1.18.0 .d.ts не приложен,
// а нам нужна лишь пара классов — сессия и тензор.
declare module "onnxruntime-node" {
  export type TensorData = Float32Array | Float64Array | Int32Array | Int8Array | BigInt64Array | Uint8Array | string[];
  export type TensorType = "float32" | "float64" | "int32" | "int8" | "int64" | "uint8" | "string";

  export class Tensor {
    constructor(type: TensorType, data: TensorData, dims: readonly number[]);
    readonly type: TensorType;
    readonly data: TensorData;
    readonly dims: readonly number[];
  }

  export type SessionOptions = {
    intraOpNumThreads?: number;
    interOpNumThreads?: number;
    graphOptimizationLevel?: "disabled" | "basic" | "extended" | "all";
    executionMode?: "sequential" | "parallel";
    logSeverityLevel?: number;
  };

  export class InferenceSession {
    static create(path: string, options?: SessionOptions): Promise<InferenceSession>;
    readonly inputNames: readonly string[];
    readonly outputNames: readonly string[];
    run(feeds: Record<string, Tensor>): Promise<Record<string, Tensor>>;
  }
}
