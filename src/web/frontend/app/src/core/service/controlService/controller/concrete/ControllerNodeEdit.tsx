import { Project } from "@/core/Project";
import { Settings } from "@/core/service/Settings";
import { ControllerClass } from "@/core/service/controlService/controller/ControllerClass";
import { TextNode } from "@/core/stage/stageObject/entity/TextNode";
import { UrlNode } from "@/core/stage/stageObject/entity/UrlNode";
import { ReferenceBlockNode } from "@/core/stage/stageObject/entity/ReferenceBlockNode";
import { LatexNode } from "@/core/stage/stageObject/entity/LatexNode";
import { isMac } from "@/utils/platform";
import { getTextNodeAction, isPointInActionStrip } from "@/utils/textNodeActionLayout";
import { openPathTarget, runCommand } from "@/utils/externalOpen";
import { CursorNameEnum } from "@/types/cursors";
import { Vector } from "@graphif/data-structures";
import { open } from "@tauri-apps/plugin-shell";
import { MouseLocation } from "../../MouseLocation";
import { Renderer } from "@/core/render/canvas2d/renderer";
import LatexEditWindow from "@/sub/LatexEditWindow";
/**
 * 包含编辑节点文字，编辑详细信息等功能的控制器
 *
 * 当有节点编辑时，会把摄像机锁定住
 */
export class ControllerNodeEditClass extends ControllerClass {
  /** 本次按下落在的动作条节点；松开时位移足够小才按「单击」触发打开 / 执行 */
  private actionPressNode: TextNode | null = null;
  /** 按下时位置（视图坐标），用于区分单击与拖拽 */
  private actionPressLocation: Vector | null = null;
  /** 双击时避免同一动作条被第二次 mouseup 再触发一次 */
  private lastActionActivatedAt = 0;
  private lastActionActivatedNodeUuid = "";

  constructor(protected readonly project: Project) {
    super(project);
  }

  mousedown = (event: MouseEvent) => {
    this.actionPressNode = null;
    this.actionPressLocation = null;
    if (event.button !== 0) {
      return;
    }
    if (this.project.controller.camera.isPreGrabbingWhenSpace) {
      return;
    }
    // Ctrl/⌘ + 双击是「编辑详细信息」，不要被单击动作条截走
    if (this.project.controller.pressingKeySet.has(isMac ? "meta" : "control")) {
      return;
    }

    const pressLocation = this.project.renderer.transformView2World(new Vector(event.clientX, event.clientY));
    const linkNode = this.findActionNode(pressLocation);
    if (!linkNode) {
      return;
    }
    this.actionPressNode = linkNode;
    this.actionPressLocation = new Vector(event.clientX, event.clientY);
  };

  mouseDoubleClick = async (event: MouseEvent) => {
    if (event.button !== 0) {
      return;
    }
    if (this.project.controller.camera.isPreGrabbingWhenSpace) {
      return;
    }

    const pressLocation = this.project.renderer.transformView2World(new Vector(event.clientX, event.clientY));

    // 节点底部的动作条（路径 / 网址 / 命令）现在是单击触发（见 mouseup）。
    // 双击时的第二次单击已经去重；这里直接吞掉，避免落到下面进入正文编辑。
    if (this.findActionNode(pressLocation)) {
      return;
    }

    const clickedEntity = this.project.stageManager.findEntityByLocation(pressLocation);

    if (clickedEntity === null) {
      return;
    }

    if (this.project.controller.pressingKeySet.has(isMac ? "meta" : "control")) {
      this.project.controllerUtils.editNodeDetails(clickedEntity);
      return;
    }

    if (clickedEntity instanceof TextNode) {
      this.project.controllerUtils.editTextNode(clickedEntity, Settings.textNodeSelectAllWhenStartEditByMouseClick);
    } else if (clickedEntity instanceof LatexNode) {
      this.editLatexNode(clickedEntity);
    } else if (clickedEntity instanceof UrlNode) {
      const diffNodeLeftTopLocation = pressLocation.subtract(clickedEntity.rectangle.leftTop);
      if (diffNodeLeftTopLocation.y < UrlNode.titleHeight) {
        this.editUrlNodeTitle(clickedEntity);
      } else {
        // 跳转链接
        open(clickedEntity.url);
      }
    } else if (clickedEntity instanceof ReferenceBlockNode) {
      // 双击引用块跳转到源头
      clickedEntity.goToSource();
    }
  };

  mouseup = (event: MouseEvent) => {
    if (event.button !== 0) {
      return;
    }
    if (this.project.controller.camera.isPreGrabbingWhenSpace) {
      return;
    }

    // nx-pg：动作条（目录 / 链接 / 文件 / 命令）从双击改为单击触发
    if (this.activateActionOnClick(event)) {
      return;
    }

    // nx-pg：节点右上角的「展开/关闭注释详情」按钮已移除，这里不再处理它的点击。
    // 处理引用按钮点击事件
    this.project.referenceManager.onClickReferenceNumber(
      this.project.renderer.transformView2World(MouseLocation.vector()),
    );
  };

  /**
   * 单击动作条时打开 / 执行。
   * 只在「按下与松开都在同一条动作条上、且几乎没有拖动」时触发——
   * 从动作条上拖动仍然是在拖节点，不会误开文件。
   * 双击时第二次 mouseup 会在 350ms 内被去重，因此不会执行两次。
   */
  private activateActionOnClick(event: MouseEvent): boolean {
    const pressNode = this.actionPressNode;
    const pressLocation = this.actionPressLocation;
    this.actionPressNode = null;
    this.actionPressLocation = null;

    if (!pressNode || !pressLocation) {
      return false;
    }
    if (pressNode.isEditing || pressNode.isHiddenBySectionCollapse) {
      return false;
    }
    // 拖动（视图坐标 6px 以上）按拖节点处理
    if (pressLocation.distance(new Vector(event.clientX, event.clientY)) > 6) {
      return false;
    }
    // 双击窗口（300ms）内同一动作条只执行一次
    if (
      pressNode.uuid === this.lastActionActivatedNodeUuid &&
      Date.now() - this.lastActionActivatedAt < 350
    ) {
      return true;
    }

    const action = getTextNodeAction(pressNode);
    if (!action) {
      return false;
    }
    this.lastActionActivatedNodeUuid = pressNode.uuid;
    this.lastActionActivatedAt = Date.now();
    if (action.kind === "exec") {
      void runCommand(action.command);
    } else {
      openPathTarget(action.target, this.project);
    }
    return true;
  }

  mousemove = (event: MouseEvent) => {
    this.project.controller.resetCountdownTimer();
    const location = this.project.renderer.transformView2World(new Vector(event.clientX, event.clientY));
    this.updateActionHover(location);

    /**
     * 如果一直显示详细信息，则不显示鼠标悬停效果
     */
    if (Settings.alwaysShowDetails) {
      return;
    }

    for (const node of this.project.stageManager.getTextNodes()) {
      node.isMouseHover = false;
      if (node.collisionBox.isContainsPoint(location)) {
        node.isMouseHover = true;
      }
    }
  };

  /** 悬停动作链接时换成手型光标，并让渲染层把那条链接显示得更亮 */
  private updateActionHover(worldLocation: Vector) {
    const linkNode = this.findActionNode(worldLocation);
    this.project.textNodeRenderer.hoveredActionNodeUuid = linkNode?.uuid ?? null;

    if (linkNode) {
      this.project.controller.setCursorName(CursorNameEnum.Pointer);
    } else if (this.project.canvas.element.style.cursor === CursorNameEnum.Pointer) {
      // 只回收自己设过的光标，别覆盖空格拖拽（grab）等其它控制器的状态
      this.project.controller.setCursorName(CursorNameEnum.Default);
    }
  }

  /** 找到鼠标位置下面的动作条（路径 / 网址 / 命令） */
  private findActionNode(worldLocation: Vector): TextNode | null {
    for (const node of this.project.stageManager.getTextNodes()) {
      if (node.isEditing || node.isHiddenBySectionCollapse) continue;
      if (isPointInActionStrip(node, worldLocation)) {
        return node;
      }
    }
    return null;
  }

  private editUrlNodeTitle(clickedUrlNode: UrlNode) {
    this.project.controller.isCameraLocked = true;
    // 停止摄像机漂移
    this.project.camera.stopImmediately();
    // 编辑节点
    clickedUrlNode.isEditingTitle = true;
    this.project.inputElement
      .input(
        this.project.renderer
          .transformWorld2View(clickedUrlNode.rectangle.location)
          .add(Vector.same(Renderer.NODE_PADDING).multiply(this.project.camera.currentScale)),
        clickedUrlNode.title,
        (text) => {
          clickedUrlNode?.rename(text);
        },
        {
          fontSize: `${Renderer.FONT_SIZE * this.project.camera.currentScale}px`,
          backgroundColor: "transparent",
          color: this.project.stageStyleManager.currentStyle.StageObjectBorder.toString(),
          outline: "none",
          marginTop: `${-8 * this.project.camera.currentScale}px`,
          width: "100vw",
        },
      )
      .then(() => {
        clickedUrlNode.isEditingTitle = false;
        this.project.controller.isCameraLocked = false;
        this.project.historyManager.recordStep();
      });
  }

  /**
   * 编辑 LaTeX 公式节点（双击时调用）
   * 弹出编辑小窗口
   */
  editLatexNode(node: LatexNode) {
    LatexEditWindow.open(this.project, node);
  }
}
