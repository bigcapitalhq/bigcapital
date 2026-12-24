import { EventEmitter2 } from '@nestjs/event-emitter';
import { WORKFLOW_EVENT } from '@/modules/EventsTracker/workflow-events';
import { AiAssistantController } from './AiAssistant.controller';

/** Exercise both callbacks of the AI SDK stream without making model requests. */
describe('AI response tracking', () => {
  const emitter = new EventEmitter2();
  const capture = jest.fn();
  emitter.on(WORKFLOW_EVENT, capture);
  const streamChat = jest.fn();
  const controller = new AiAssistantController(
    { streamChat } as never,
    emitter,
  );
  const dto = {
    conversationId: 1,
    messages: [{ content: 'private question' }],
  };
  const response = { on: jest.fn() };

  /** Supply the terminal callback a representative result with sensitive generated content. */
  async function run(status: string) {
    streamChat.mockResolvedValueOnce({
      result: {
        /** A stream failure can reach both the error handler and the finish callback. */
        async pipeUIMessageStreamToResponse(_res, handlers) {
          if (status === 'failed')
            handlers.onError(new Error('private message'));
          await handlers.onFinish({
            responseMessage: { parts: [{ text: 'private answer' }] },
            isAborted: status === 'aborted',
            outcome: { status },
          });
        },
      },
      onError: jest.fn(),
      onFinish: jest.fn(),
    });
    await controller.chat(dto as never, {} as never, response as never);
  }

  /** Reset the capture spy between streams. */
  afterEach(() => {
    jest.clearAllMocks();
  });

  it.each([
    ['completed', 'AI response generated'],
    ['failed', 'AI response failed'],
  ])(
    'records one safe event when a stream is %s',
    /** Only share the outcome and regeneration flag. */
    async (status, event) => {
      await run(status);
      expect(capture.mock.calls).toEqual([
        [{ event, properties: { regenerated: false } }],
      ]);
    },
  );

  /** Do not count a cancelled stream as either a success or a provider failure. */
  it('ignores explicit user cancellations', async () => {
    await run('aborted');
    expect(capture).not.toHaveBeenCalled();
  });

  /** Keep the original exception available to Nest and exclude its details from analytics. */
  it('records startup failures without leaking the question or error', async () => {
    const error = new Error('private provider response');
    streamChat.mockRejectedValueOnce(error);
    await expect(
      controller.chat(dto as never, {} as never, response as never),
    ).rejects.toBe(error);
    expect(capture.mock.calls).toEqual([
      [{ event: 'AI response failed', properties: { regenerated: false } }],
    ]);
  });
});
