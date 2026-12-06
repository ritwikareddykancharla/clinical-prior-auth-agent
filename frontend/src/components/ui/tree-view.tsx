import * as React from "react"
import { RiArrowRightSLine, RiDraggable } from "@create-ui/assets/icons"
import { cva, type VariantProps } from "class-variance-authority"
import {
  Button as AriaButton,
  DropIndicator as AriaDropIndicator,
  Tree as AriaTree,
  TreeItem as AriaTreeItem,
  TreeItemContent as AriaTreeItemContent,
  composeRenderProps,
  useDragAndDrop,
  type TreeItemProps as AriaTreeItemProps,
  type TreeProps as AriaTreeProps,
  type Key,
  type Selection,
  type TreeItemContentRenderProps,
} from "react-aria-components"

import { cn } from "@/lib/utils"
import { Checkbox } from "@/components/ui/checkbox"

type TreeViewSize = "xs" | "sm"
type TreeViewAppearance = "solid" | "ghost"
type TreeViewWidth = "fill" | "hug"

// `line` continues an ancestor's branch past this row; `elbow` is this row's own connector.
type TreeViewGuide = "none" | "line" | "elbow" | "elbow-end"

type TreeViewMovePosition = "before" | "after" | "on"

type TreeViewMoveEvent = {
  keys: Key[]
  targetKey: Key
  position: TreeViewMovePosition
}

const TREE_VIEW_DRAG_TYPE = "application/vnd.createui.tree-view-item"

// `overflow` is clipped only while a row moves, so a resting row never crops its focus outline.
const TREE_VIEW_CSS = `
@keyframes tree-view-row-in {
  from { height: 0; opacity: 0; overflow: clip; }
  99% { overflow: clip; }
  to { height: var(--tree-view-row-h); opacity: 1; overflow: visible; }
}

@keyframes tree-view-row-out {
  from { height: var(--tree-view-row-h); opacity: 1; overflow: clip; }
  to { height: 0; opacity: 0; overflow: clip; }
}
`.trim()

const ROW_HEIGHT: Record<TreeViewSize, string> = {
  xs: "26px",
  sm: "40px",
}

const CONTENT_CLASSES: Record<TreeViewSize, string> = {
  xs: "h-[26px] gap-component-xs",
  sm: "h-10 gap-component-sm",
}

const WRAPPER_CLASSES: Record<TreeViewSize, string> = {
  xs: "gap-component-xs p-component-xs rounded-component-md",
  sm: "gap-component-sm p-component-sm rounded-component-lg",
}

const INDENT_CLASSES: Record<TreeViewSize, string> = {
  xs: "h-full w-6",
  sm: "h-full w-9",
}

const GUIDE_LINE_CLASSES: Record<TreeViewSize, string> = {
  xs: "inset-y-0 w-3",
  sm: "inset-y-0 w-[18px]",
}

// The elbow stops on the wrapper's centre line.
const GUIDE_ELBOW_CLASSES: Record<TreeViewSize, string> = {
  xs: "top-0 bottom-[13px] w-3",
  sm: "top-0 bottom-5 w-[18px]",
}

const CONTROL_CLASSES: Record<TreeViewSize, string> = {
  xs: "size-4 [&_svg]:size-4",
  sm: "size-5 [&_svg]:size-5",
}

const SLOT_BOX_CLASSES: Record<TreeViewSize, string> = {
  xs: "size-4",
  sm: "size-5",
}

const LEADING_CLASSES: Record<TreeViewSize, string> = {
  xs: "size-4 [&_svg]:size-3",
  sm: "size-5 [&_svg]:size-4",
}

const TRAILING_CLASSES: Record<TreeViewSize, string> = {
  xs: "h-4 min-w-4 [&_svg]:size-3",
  sm: "h-5 min-w-5 [&_svg]:size-4",
}

const LABEL_CLASSES: Record<TreeViewSize, string> = {
  xs: "text-ui-control-sm",
  sm: "text-ui-control-md",
}

const treeViewVariants = cva([
  // base
  "flex flex-col outline-hidden",
])

const treeViewItemVariants = cva([
  // base
  "group/tree-view-item relative block outline-hidden",
  // enter
  "animate-[tree-view-row-in_200ms_ease-out]",
  // data-[exiting]
  "data-[exiting]:pointer-events-none data-[exiting]:animate-[tree-view-row-out_150ms_ease-in_forwards]",
  // data-[selection-mode]
  "data-[selection-mode]:cursor-pointer data-[selection-mode]:select-none",
  // data-[has-child-items]
  "data-[has-child-items]:cursor-pointer data-[has-child-items]:select-none",
  // data-disabled
  "data-disabled:cursor-not-allowed!",
  // motion-reduce
  "motion-reduce:animate-none",
])

const treeViewItemWrapperVariants = cva(
  [
    // base
    "relative flex min-w-0 items-center outline-solid outline-1 outline-transparent -outline-offset-1",
    // drag frame: a pseudo element, since the single outline property is already taken
    "after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-dashed after:border-transparent",
    // transition
    "transition-[color,background-color,outline-color,opacity] duration-200 ease-out after:transition-colors after:duration-200 motion-reduce:transition-none motion-reduce:after:transition-none",
    // group-data-[focus-visible]
    "group-data-[focus-visible]/tree-view-item:outline-primary-base",
    "in-data-[pointer-drop]:group-data-[focus-visible]/tree-view-item:outline-transparent!",
    // group-data-[drop-target]
    "group-data-[drop-target]/tree-view-item:bg-weak group-data-[drop-target]/tree-view-item:outline-primary-base",
    // group-data-[dragging]
    "group-data-[dragging]/tree-view-item:bg-weak group-data-[dragging]/tree-view-item:opacity-50",
    "group-data-[dragging]/tree-view-item:after:border-medium group-data-[dragging]/tree-view-item:outline-transparent!",
  ],
  {
    variants: {
      size: WRAPPER_CLASSES,
      appearance: {
        solid: [
          // group-data-[hovered]
          "group-data-[hovered]/tree-view-item:bg-weak",
          // group-data-[selected]
          "group-data-[selected]/tree-view-item:bg-weak",
        ],
        ghost: "",
      },
      width: {
        fill: "flex-1",
        hug: "w-fit max-w-full",
      },
    },
    defaultVariants: { size: "sm", appearance: "solid", width: "fill" },
  }
)

const treeViewItemLabelVariants = cva(
  [
    // base
    "min-w-0 flex-1 truncate text-body",
    // transition
    "transition-colors duration-200 ease-out motion-reduce:transition-none",
    // group-data-[disabled]
    "group-data-[disabled]/tree-view-item:text-disabled",
  ],
  {
    variants: {
      size: LABEL_CLASSES,
      appearance: {
        solid: "group-data-[selected]/tree-view-item:text-strongest",
        ghost: [
          "group-data-[hovered]/tree-view-item:text-strongest",
          "group-data-[focus-visible]/tree-view-item:text-strongest",
          "group-data-[selected]/tree-view-item:text-strongest",
          "group-data-[dragging]/tree-view-item:text-strongest",
        ],
      },
    },
    defaultVariants: { size: "sm", appearance: "solid" },
  }
)

type TreeViewContextValue = {
  size: TreeViewSize
  appearance: TreeViewAppearance
  width: TreeViewWidth
  guides: boolean
  showDragHandle: boolean
  selectable: boolean
  isSelected: (key: Key) => boolean
  isIndeterminate: (key: Key) => boolean
  toggle: (key: Key) => void
  expandOnPress: boolean
  toggleExpanded: (key: Key) => void
  isCollapsing: (key: Key) => boolean
  isExiting: (key: Key) => boolean
}

// Must match the exit animation on `treeViewItemVariants`.
const EXIT_DURATION = 150

const TreeViewContext = React.createContext<TreeViewContextValue | null>(null)

function useTreeViewContext() {
  const context = React.useContext(TreeViewContext)
  if (!context) {
    throw new Error("TreeView parts must be used inside <TreeView>.")
  }
  return context
}

// A parent's own connector becomes a pass-through line if it has siblings below, else empty.
function childGuides(
  parentGuides: TreeViewGuide[],
  isLast: boolean
): TreeViewGuide[] {
  const inherited = parentGuides.map<TreeViewGuide>((guide, index) => {
    if (index < parentGuides.length - 1) return guide
    return guide === "elbow" ? "line" : "none"
  })
  return [...inherited, isLast ? "elbow-end" : "elbow"]
}

function isTreeViewItemElement(
  node: React.ReactNode
): node is React.ReactElement<TreeViewItemProps> {
  return React.isValidElement(node) && node.type === TreeViewItem
}

function isTreeViewItemRowElement(
  node: React.ReactNode
): node is React.ReactElement<TreeViewItemRowProps> {
  return React.isValidElement(node) && node.type === TreeViewItemRow
}

function flattenChildren(children: React.ReactNode): React.ReactNode[] {
  const flat: React.ReactNode[] = []

  React.Children.forEach(children, (child) => {
    if (React.isValidElement(child) && child.type === React.Fragment) {
      const props = child.props as { children?: React.ReactNode }
      flat.push(...flattenChildren(props.children))
      return
    }
    flat.push(child)
  })

  return flat
}

function withGuides(
  children: React.ReactNode,
  parentGuides: TreeViewGuide[],
  { root = false }: { root?: boolean } = {}
) {
  const flat = flattenChildren(children)
  const lastIndex = flat.reduce(
    (last, child, index) => (isTreeViewItemElement(child) ? index : last),
    -1
  )

  return flat.map((child, index) => {
    if (!isTreeViewItemElement(child)) {
      return (
        <React.Fragment key={`tree-view-node-${index}`}>{child}</React.Fragment>
      )
    }
    return React.cloneElement(child, {
      key: child.key ?? String(child.props.id),
      __guides: root ? [] : childGuides(parentGuides, index === lastIndex),
    } as Partial<TreeViewItemProps> & { key: React.Key })
  })
}

type TreeViewStructure = {
  keys: Key[]
  childrenOf: Map<Key, Key[]>
  descendantsOf: Map<Key, Key[]>
  ancestorsOf: Map<Key, Key[]>
  labelOf: Map<Key, string>
}

// The tree shape is read off the JSX: React Aria flattens it into a collection.
function readStructure(children: React.ReactNode): TreeViewStructure {
  const structure: TreeViewStructure = {
    keys: [],
    childrenOf: new Map(),
    descendantsOf: new Map(),
    ancestorsOf: new Map(),
    labelOf: new Map(),
  }

  function walk(nodes: React.ReactNode, ancestors: Key[]): Key[] {
    const keys: Key[] = []

    for (const child of flattenChildren(nodes)) {
      if (!isTreeViewItemElement(child)) continue
      const key = child.props.id
      if (key == null) continue

      keys.push(key)
      structure.keys.push(key)
      structure.ancestorsOf.set(key, ancestors)
      if (child.props.textValue) {
        structure.labelOf.set(key, child.props.textValue)
      }

      const directChildren = walk(child.props.children, [...ancestors, key])
      structure.childrenOf.set(key, directChildren)

      const descendants = directChildren.flatMap((childKey) => [
        childKey,
        ...(structure.descendantsOf.get(childKey) ?? []),
      ])
      structure.descendantsOf.set(key, descendants)
    }

    return keys
  }

  walk(children, [])
  return structure
}

function toKeySet(selection: Selection | undefined, allKeys: Key[]): Set<Key> {
  if (selection === "all") return new Set(allKeys)
  return new Set(selection ?? [])
}

type TreeViewProps<T extends object = object> = Omit<
  AriaTreeProps<T>,
  "className" | "style" | "children"
> & {
  children?: React.ReactNode
  className?: string
  size?: TreeViewSize
  appearance?: TreeViewAppearance
  width?: TreeViewWidth
  guides?: boolean
  showDragHandle?: boolean
  showCheckbox?: boolean
  selectionCascade?: boolean
  dragAndDrop?: boolean
  onMove?: (event: TreeViewMoveEvent) => void
  isDropTargetDisabled?: (key: Key) => boolean
}

function TreeView<T extends object = object>({
  className,
  children,
  size = "sm",
  appearance = "solid",
  width = "fill",
  guides = true,
  showDragHandle,
  showCheckbox,
  selectionCascade,
  dragAndDrop = false,
  onMove,
  isDropTargetDisabled,
  selectionMode = "none",
  selectedKeys,
  defaultSelectedKeys,
  onSelectionChange,
  expandedKeys,
  defaultExpandedKeys,
  onExpandedChange,
  ...props
}: TreeViewProps<T>) {
  const structure = React.useMemo(() => readStructure(children), [children])

  const [internalSelection, setInternalSelection] = React.useState<Selection>(
    () => toKeySet(defaultSelectedKeys as Selection | undefined, structure.keys)
  )
  const isControlled = selectedKeys !== undefined
  const selection = isControlled
    ? (selectedKeys as Selection)
    : internalSelection

  const selectedSet = React.useMemo(
    () => toKeySet(selection, structure.keys),
    [selection, structure.keys]
  )

  const cascade = selectionCascade ?? selectionMode === "multiple"

  // --- Expansion ------------------------------------------------------------
  // Collapsing is deferred by one animation: the subtree unmounts once it has played out.
  const [internalExpanded, setInternalExpanded] = React.useState<Set<Key>>(
    () => new Set(defaultExpandedKeys ?? [])
  )
  const [collapsing, setCollapsing] = React.useState<Set<Key>>(
    () => new Set<Key>()
  )
  const exitTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const expandedControlled = expandedKeys !== undefined
  const expandedSet = React.useMemo(
    () => new Set<Key>(expandedControlled ? expandedKeys : internalExpanded),
    [expandedControlled, expandedKeys, internalExpanded]
  )

  React.useEffect(
    () => () => {
      if (exitTimer.current) clearTimeout(exitTimer.current)
    },
    []
  )

  const handleExpandedChange = React.useCallback(
    (next: Set<Key>) => {
      if (exitTimer.current) {
        clearTimeout(exitTimer.current)
        exitTimer.current = null
      }

      const commitExpanded = () => {
        if (!expandedControlled) setInternalExpanded(next)
        onExpandedChange?.(next)
      }

      const closing = [...expandedSet].filter((key) => !next.has(key))
      if (closing.length === 0) {
        setCollapsing((prev) => (prev.size === 0 ? prev : new Set<Key>()))
        commitExpanded()
        return
      }

      setCollapsing(new Set(closing))
      exitTimer.current = setTimeout(() => {
        exitTimer.current = null
        setCollapsing((prev) => (prev.size === 0 ? prev : new Set<Key>()))
        commitExpanded()
      }, EXIT_DURATION)
    },
    [expandedControlled, expandedSet, onExpandedChange]
  )

  const exiting = React.useMemo(() => {
    if (collapsing.size === 0) return new Set<Key>()
    const keys = new Set<Key>()
    for (const key of collapsing) {
      for (const descendant of structure.descendantsOf.get(key) ?? []) {
        keys.add(descendant)
      }
    }
    return keys
  }, [collapsing, structure.descendantsOf])

  const isCollapsing = React.useCallback(
    (key: Key) => collapsing.has(key),
    [collapsing]
  )
  const isExiting = React.useCallback((key: Key) => exiting.has(key), [exiting])

  // --- Selection ------------------------------------------------------------

  const commit = React.useCallback(
    (next: Set<Key>) => {
      if (!isControlled) setInternalSelection(next)
      onSelectionChange?.(next)
    },
    [isControlled, onSelectionChange]
  )

  const applyCascade = React.useCallback(
    (key: Key, select: boolean) => {
      const next = new Set(selectedSet)
      const subtree = [key, ...(structure.descendantsOf.get(key) ?? [])]
      for (const item of subtree) {
        if (select) next.add(item)
        else next.delete(item)
      }

      const ancestors = [...(structure.ancestorsOf.get(key) ?? [])].reverse()
      for (const ancestor of ancestors) {
        const kids = structure.childrenOf.get(ancestor) ?? []
        if (kids.length > 0 && kids.every((kid) => next.has(kid))) {
          next.add(ancestor)
        } else {
          next.delete(ancestor)
        }
      }

      commit(next)
    },
    [commit, selectedSet, structure]
  )

  const toggle = React.useCallback(
    (key: Key) => {
      const select = !selectedSet.has(key)
      if (!cascade) {
        const next = new Set(selectedSet)
        if (select) next.add(key)
        else next.delete(key)
        commit(next)
        return
      }
      applyCascade(key, select)
    },
    [applyCascade, cascade, commit, selectedSet]
  )

  // React Aria toggles exactly one row per interaction, so the changed key is recovered by diffing.
  const handleSelectionChange = React.useCallback(
    (next: Selection) => {
      if (!cascade) {
        if (!isControlled) setInternalSelection(next)
        onSelectionChange?.(next)
        return
      }

      const nextSet = toKeySet(next, structure.keys)
      const changed = structure.keys.filter(
        (key) => nextSet.has(key) !== selectedSet.has(key)
      )
      if (changed.length !== 1) {
        commit(nextSet)
        return
      }
      applyCascade(changed[0], nextSet.has(changed[0]))
    },
    [
      applyCascade,
      cascade,
      commit,
      isControlled,
      onSelectionChange,
      selectedSet,
      structure.keys,
    ]
  )

  const isSelected = React.useCallback(
    (key: Key) => selectedSet.has(key),
    [selectedSet]
  )

  const isIndeterminate = React.useCallback(
    (key: Key) =>
      cascade &&
      !selectedSet.has(key) &&
      (structure.descendantsOf.get(key) ?? []).some((child) =>
        selectedSet.has(child)
      ),
    [cascade, selectedSet, structure.descendantsOf]
  )

  const toggleExpanded = React.useCallback(
    (key: Key) => {
      const next = new Set(expandedSet)
      if (!next.delete(key)) next.add(key)
      handleExpandedChange(next)
    },
    [expandedSet, handleExpandedChange]
  )

  // React Aria focus-rings the drop target after every drop, pointer drops too.
  const pointerDrag = React.useRef(false)
  const [pointerDrop, setPointerDrop] = React.useState(false)
  React.useEffect(() => {
    if (!dragAndDrop) return
    const onInput = (event: Event) => {
      pointerDrag.current = event.type === "pointerdown"
      setPointerDrop(false)
    }
    document.addEventListener("pointerdown", onInput, true)
    document.addEventListener("keydown", onInput, true)
    return () => {
      document.removeEventListener("pointerdown", onInput, true)
      document.removeEventListener("keydown", onInput, true)
    }
  }, [dragAndDrop])
  const markDrop = () => {
    if (pointerDrag.current) setPointerDrop(true)
  }

  const { dragAndDropHooks } = useDragAndDrop({
    isDisabled: !dragAndDrop,
    acceptedDragTypes: [TREE_VIEW_DRAG_TYPE],
    getDropOperation: () => "move",
    getItems: (keys) =>
      [...keys].map((key) => ({
        [TREE_VIEW_DRAG_TYPE]: String(key),
        "text/plain": structure.labelOf.get(key) ?? String(key),
      })),
    // React Aria hands this only the serialised drag items, not the row itself.
    renderDragPreview: (items) => (
      <div
        data-slot="tree-view-drag-preview"
        className={cn(
          "bg-static border-medium shadow-neutral-lg flex w-fit items-center border opacity-50",
          appearance === "ghost" ? "text-strongest" : "text-body",
          WRAPPER_CLASSES[size],
          LABEL_CLASSES[size]
        )}
      >
        {items[0]["text/plain"]}
      </div>
    ),
    renderDropIndicator: (target) => (
      <AriaDropIndicator
        target={target}
        className={cn(
          "relative z-10 h-0 outline-hidden",
          "before:bg-primary-base before:absolute before:inset-x-0 before:-top-px before:h-0.5 before:origin-center before:scale-x-90 before:rounded-full before:opacity-0",
          "before:transition-[opacity,scale] before:duration-150 before:ease-out motion-reduce:before:transition-none",
          "data-[drop-target]:before:scale-x-100 data-[drop-target]:before:opacity-100"
        )}
      />
    ),
    shouldAcceptItemDrop: (target) =>
      isDropTargetDisabled ? !isDropTargetDisabled(target.key) : true,
    onReorder: (event) => {
      markDrop()
      onMove?.({
        keys: [...event.keys],
        targetKey: event.target.key,
        position: event.target.dropPosition as TreeViewMovePosition,
      })
    },
    onItemDrop: async (event) => {
      if (!event.isInternal) return
      markDrop()
      const keys = await Promise.all(
        event.items
          .filter((item) => item.kind === "text")
          .map((item) => item.getText(TREE_VIEW_DRAG_TYPE))
      )
      onMove?.({
        keys: keys.filter(Boolean),
        targetKey: event.target.key,
        position: "on",
      })
    },
  })

  const context = React.useMemo<TreeViewContextValue>(
    () => ({
      size,
      appearance,
      width,
      guides,
      showDragHandle: showDragHandle ?? dragAndDrop,
      selectable: showCheckbox ?? selectionMode === "multiple",
      isSelected,
      isIndeterminate,
      toggle,
      expandOnPress: selectionMode === "single" && !showCheckbox,
      toggleExpanded,
      isCollapsing,
      isExiting,
    }),
    [
      appearance,
      dragAndDrop,
      guides,
      isCollapsing,
      isExiting,
      isIndeterminate,
      isSelected,
      selectionMode,
      showCheckbox,
      showDragHandle,
      size,
      toggle,
      toggleExpanded,
      width,
    ]
  )

  return (
    <TreeViewContext.Provider value={context}>
      {/* Outside the tree: React Aria builds its collection from the children. */}
      <style precedence="default">{TREE_VIEW_CSS}</style>
      <AriaTree
        data-slot="tree-view"
        data-size={size}
        data-appearance={appearance}
        data-width={width}
        data-pointer-drop={pointerDrop || undefined}
        selectionMode={selectionMode}
        selectedKeys={selection}
        onSelectionChange={handleSelectionChange}
        expandedKeys={expandedSet}
        onExpandedChange={handleExpandedChange}
        dragAndDropHooks={dragAndDrop ? dragAndDropHooks : undefined}
        style={{ "--tree-view-row-h": ROW_HEIGHT[size] } as React.CSSProperties}
        className={cn(treeViewVariants(), className)}
        {...props}
      >
        {withGuides(children, [], { root: true })}
      </AriaTree>
    </TreeViewContext.Provider>
  )
}

type TreeViewItemProps = Omit<AriaTreeItemProps, "className" | "children"> & {
  id: Key
  children?: React.ReactNode
  className?: string
  __guides?: TreeViewGuide[]
}

function TreeViewItem({
  id,
  className,
  children,
  __guides = [],
  ...props
}: TreeViewItemProps) {
  const { size, isCollapsing, isExiting } = useTreeViewContext()

  const rows: React.ReactNode[] = []
  const nested: React.ReactNode[] = []
  for (const child of flattenChildren(children)) {
    if (isTreeViewItemElement(child)) nested.push(child)
    else rows.push(child)
  }

  // React Aria re-renders rows outside their declaring JSX, so per-row data travels as props.
  const stampedRows = rows.map((child, index) =>
    isTreeViewItemRowElement(child)
      ? React.cloneElement(child, {
          key: child.key ?? `tree-view-row-${index}`,
          __guides,
          __itemId: id,
        } as Partial<TreeViewItemRowProps>)
      : child
  )

  return (
    <AriaTreeItem
      id={id}
      data-slot="tree-view-item"
      data-size={size}
      data-collapsing={isCollapsing(id) || undefined}
      data-exiting={isExiting(id) || undefined}
      className={composeRenderProps(className, (className) =>
        cn(treeViewItemVariants(), className)
      )}
      {...props}
    >
      {stampedRows}
      {withGuides(nested, __guides)}
    </AriaTreeItem>
  )
}

type TreeViewItemRowProps = {
  children?: React.ReactNode
  className?: string
  icon?: React.ReactNode
  trailing?: React.ReactNode
  __guides?: TreeViewGuide[]
  __itemId?: Key
}

function TreeViewItemRow({
  children,
  className,
  icon,
  trailing,
  __guides = [],
  __itemId,
}: TreeViewItemRowProps) {
  const {
    size,
    appearance,
    width,
    guides,
    showDragHandle,
    selectable,
    expandOnPress,
    toggleExpanded,
  } = useTreeViewContext()
  const labelId = React.useId()

  return (
    <AriaTreeItemContent>
      {(renderProps: TreeItemContentRenderProps) => (
        <div
          data-slot="tree-view-item-content"
          className={cn("flex items-center", CONTENT_CLASSES[size])}
        >
          {showDragHandle && <TreeViewItemDragHandle />}
          {guides &&
            __guides.map((guide, index) => (
              <TreeViewIndent key={index} guide={guide} size={size} />
            ))}
          {!guides &&
            __guides.length > 0 &&
            Array.from({ length: __guides.length }, (_, index) => (
              <TreeViewIndent key={index} guide="none" size={size} />
            ))}
          <div
            data-slot="tree-view-item-wrapper"
            className={cn(
              treeViewItemWrapperVariants({ size, appearance, width }),
              className
            )}
            onClick={(event) => {
              if (
                !expandOnPress ||
                !renderProps.hasChildItems ||
                renderProps.isDisabled ||
                __itemId == null ||
                (event.target as Element).closest(
                  "[data-slot=tree-view-item-expander]"
                )
              )
                return
              toggleExpanded(__itemId)
            }}
          >
            {renderProps.hasChildItems && <TreeViewItemExpander />}
            {icon != null ? (
              <TreeViewItemIcon>{icon}</TreeViewItemIcon>
            ) : (
              selectable &&
              __itemId != null && (
                <TreeViewItemCheckbox itemId={__itemId} labelId={labelId} />
              )
            )}
            <TreeViewItemLabel id={labelId}>{children}</TreeViewItemLabel>
            {trailing != null && (
              <TreeViewItemTrailing>{trailing}</TreeViewItemTrailing>
            )}
          </div>
        </div>
      )}
    </AriaTreeItemContent>
  )
}

function TreeViewIndent({
  guide,
  size,
}: {
  guide: TreeViewGuide
  size: TreeViewSize
}) {
  const showLine = guide === "line" || guide === "elbow"
  const showElbow = guide === "elbow" || guide === "elbow-end"

  return (
    <div
      aria-hidden
      data-slot="tree-view-indent"
      data-guide={guide}
      className={cn("relative shrink-0", INDENT_CLASSES[size])}
    >
      {showLine && (
        <span
          className={cn(
            "border-light absolute right-0 border-l",
            GUIDE_LINE_CLASSES[size]
          )}
        />
      )}
      {showElbow && (
        <span
          className={cn(
            "rounded-bl-component-md border-light absolute right-0 border-b border-l",
            GUIDE_ELBOW_CLASSES[size]
          )}
        />
      )}
    </div>
  )
}

function TreeViewItemDragHandle({ className }: { className?: string }) {
  const { size } = useTreeViewContext()

  return (
    <AriaButton
      slot="drag"
      data-slot="tree-view-item-drag-handle"
      className={cn(
        // base
        "text-placeholder flex shrink-0 cursor-grab items-center justify-center bg-transparent outline-hidden",
        // transition
        "transition-colors duration-200 ease-out motion-reduce:transition-none",
        // hover / active
        "hover:text-body active:cursor-grabbing",
        CONTROL_CLASSES[size],
        className
      )}
    >
      <RiDraggable aria-hidden />
    </AriaButton>
  )
}

function TreeViewItemExpander({ className }: { className?: string }) {
  const { size } = useTreeViewContext()

  return (
    <AriaButton
      slot="chevron"
      data-slot="tree-view-item-expander"
      className={cn(
        // base
        "text-placeholder flex shrink-0 cursor-pointer items-center justify-center bg-transparent outline-hidden",
        // transition
        "transition-[rotate,color] duration-200 ease-out motion-reduce:transition-none",
        // hover
        "hover:text-body",
        // group-data-[expanded]
        "group-data-[expanded]/tree-view-item:rotate-90",
        // group-data-[collapsing]
        "group-data-[collapsing]/tree-view-item:rotate-0!",
        // group-data-[disabled]
        "group-data-[disabled]/tree-view-item:text-disabled",
        CONTROL_CLASSES[size],
        className
      )}
    >
      <RiArrowRightSLine aria-hidden />
    </AriaButton>
  )
}

function TreeViewItemCheckbox({
  itemId,
  labelId,
  className,
}: {
  itemId: Key
  labelId?: string
  className?: string
}) {
  const { size, isSelected, isIndeterminate, toggle } = useTreeViewContext()
  const checked = isSelected(itemId)
    ? true
    : isIndeterminate(itemId)
      ? "indeterminate"
      : false

  return (
    <div
      data-slot="tree-view-item-leading"
      className={cn(
        "flex shrink-0 items-center justify-center",
        SLOT_BOX_CLASSES[size]
      )}
    >
      <Checkbox
        variant="neutral"
        size={size}
        checked={checked}
        aria-labelledby={labelId}
        onCheckedChange={() => toggle(itemId)}
        // The row is pressable too; keep a checkbox click from toggling twice.
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
        className={className}
      />
    </div>
  )
}

function TreeViewItemIcon({
  className,
  ...props
}: React.ComponentProps<"span">) {
  const { size } = useTreeViewContext()

  return (
    <span
      data-slot="tree-view-item-icon"
      className={cn(
        "text-placeholder flex shrink-0 items-center justify-center",
        LEADING_CLASSES[size],
        className
      )}
      {...props}
    />
  )
}

function TreeViewItemLabel({
  className,
  ...props
}: React.ComponentProps<"span">) {
  const { size, appearance } = useTreeViewContext()

  return (
    <span
      data-slot="tree-view-item-label"
      className={cn(treeViewItemLabelVariants({ size, appearance }), className)}
      {...props}
    />
  )
}

function TreeViewItemTrailing({
  className,
  ...props
}: React.ComponentProps<"span">) {
  const { size } = useTreeViewContext()

  return (
    <span
      data-slot="tree-view-item-trailing"
      className={cn(
        "flex shrink-0 items-center justify-center",
        TRAILING_CLASSES[size],
        className
      )}
      {...props}
    />
  )
}

export {
  TreeView,
  TreeViewItem,
  TreeViewItemCheckbox,
  TreeViewItemDragHandle,
  TreeViewItemExpander,
  TreeViewItemIcon,
  TreeViewItemLabel,
  TreeViewItemRow,
  TreeViewItemTrailing,
  treeViewItemLabelVariants,
  treeViewItemVariants,
  treeViewItemWrapperVariants,
  treeViewVariants,
}
export type {
  TreeViewAppearance,
  TreeViewGuide,
  TreeViewItemProps,
  TreeViewItemRowProps,
  TreeViewMoveEvent,
  TreeViewMovePosition,
  TreeViewProps,
  TreeViewSize,
  TreeViewWidth,
}
