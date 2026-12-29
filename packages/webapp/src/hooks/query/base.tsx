// Query client config.
export const queryConfig = {
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: true,
      staleTime: 30000,
    },
  },
};

// Keep a draft's available senders stable while editing and reload them on reopen.
export const mailDraftQueryOptions = {
  staleTime: Infinity,
  gcTime: 0,
};
