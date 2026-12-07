import { ModuleBase } from '../../runtime/types/module.js';
import { zodActionsOf } from '../../runtime/action-decorator.js';
import type { ZodBoundAction } from '../../runtime/action-decorator.js';
import { container } from '../../runtime/container.js';
import type { Container } from '../../runtime/container.js';
import { ACTIONS } from './actions/_manifest.generated.js';

export class SystemModule extends ModuleBase {
  override readonly id = 'system';
  override readonly title = '系统';
  override readonly order = 40;
  override readonly actions!: ZodBoundAction[];

  constructor(c: Container = container) {
    super();
    this.actions = ACTIONS.flatMap((Cls) => zodActionsOf(c.create(Cls)));
  }
}

export const systemModule = new SystemModule();
export default systemModule;

// 兼容既有测试/调用方：原先从 modules/system/index.js 直接取这些纯函数。
export {
  normalizeTarget,
  openCommand,
  execCommand,
  openWithSystem,
  decodeHtmlEntities,
  extractHtmlTitle,
  detectHtmlCharset,
  fetchUrlTitle,
} from './service.js';