import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type ReactionSummaryDocument = HydratedDocument<ReactionSummary>;

@Schema({
  timestamps: true,
  versionKey: false,
  collection: 'reaction_summaries',
})
export class ReactionSummary {
  @Prop({ type: String })
  _id: string;

  @Prop({ type: Object, default: {} })
  reactions: Record<string, number>;

  @Prop({ type: Number, default: 0, min: 0 })
  totalReactions: number;

  @Prop({ type: Number, default: 0, min: 0 })
  handRaises: number;

  createdAt: Date;
  updatedAt: Date;
}

export const ReactionSummarySchema =
  SchemaFactory.createForClass(ReactionSummary);
