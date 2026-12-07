import { ModuleBase } from '../../runtime/types/module.js';
import { zodActionsOf } from '../../runtime/action-decorator.js';
import type { ZodBoundAction } from '../../runtime/action-decorator.js';
import { container } from '../../runtime/container.js';
import type { Container } from '../../runtime/container.js';
import { ACTIONS } from './actions/_manifest.generated.js';

export class HomeModule extends ModuleBase {
  override readonly id = 'home';
  override readonly title = '首页';
  override readonly order = 1;
  override readonly actions!: ZodBoundAction[];

  constructor(c: Container = container) {
    super();
    this.actions = ACTIONS.flatMap((Cls) => zodActionsOf(c.create(Cls)));
  }
}

export const homeModule = new HomeModule();
export default homeModule;