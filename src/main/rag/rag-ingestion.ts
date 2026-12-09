import type {
  IMessagePreview,
  IMessageReadResult,
} from '../../shared/contracts/app-api';
import { chunkMessages, type MessageChunk } from './message-chunker';
import { MessageProcessingLedger } from './message-processing-ledger';

type MessageReadFunction = () => Promise<IMessageReadResult>;
type MessageChunker = (messages: IMessagePreview[]) => MessageChunk[];

export class RagIngestionService {
  constructor(
    private readonly ledger: MessageProcessingLedger,
    private readonly chunk: MessageChunker = chunkMessages,
  ) {}

  async ingest(readMessages: MessageReadFunction): Promise<IMessageReadResult> {
    const result = await readMessages();
    if (result.status === 'connected') {
      const messagesToChunk = this.ledger.getMessagesNeedingChunking(
        result.messages,
      );
      const chunks =
        messagesToChunk.length > 0 ? this.chunk(messagesToChunk) : [];
      this.ledger.recordAndChunkMessages(result.messages, chunks);
    }
    return result;
  }
}
