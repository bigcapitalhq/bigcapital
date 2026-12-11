import { hashKey } from '@tanstack/react-query';
import { useRef } from 'react';
import type {
  MutationFunction,
  MutationFunctionContext,
} from '@tanstack/react-query';

function createIdempotencyKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join(
    '',
  );
}

export function useIdempotentMutationFn<TData, TVariables>(
  submit: (variables: TVariables, idempotencyKey: string) => Promise<TData>,
): MutationFunction<TData, TVariables> {
  const pendingKeys = useRef(new Map<string, string>());
  const executionKeys = useRef(new WeakMap<MutationFunctionContext, string>());

  return async (variables, context) => {
    const fingerprint = hashKey([variables]);
    let key = executionKeys.current.get(context);
    if (!key) {
      key = pendingKeys.current.get(fingerprint) ?? createIdempotencyKey();
      pendingKeys.current.set(fingerprint, key);
      // React Query uses the same context for each retry of a mutation.
      executionKeys.current.set(context, key);
    }

    // A failed response can leave the outcome unknown. Keep the key for resubmission.
    const result = await submit(variables, key);
    if (pendingKeys.current.get(fingerprint) === key) {
      pendingKeys.current.delete(fingerprint);
    }
    return result;
  };
}
