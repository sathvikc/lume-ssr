import { renderArray, type SafeString } from 'lume-ssr';
type Markup = string | SafeString;
type MarkupInput = Markup | PromiseLike<Markup>;

declare function mutableOnly<T>(items: T[], render: (item: T) => Markup): string;
declare function mutableOnly<T>(items: T[], render: (item: T) => MarkupInput): string | Promise<string>;
declare function acceptsReadonly<T>(items: readonly T[], render: (item: T) => Markup): string;
declare function acceptsReadonly<T>(items: readonly T[], render: (item: T) => MarkupInput): string | Promise<string>;

const oldStandIn: typeof renderArray = mutableOnly;
const updatedStandIn: typeof renderArray = acceptsReadonly;
