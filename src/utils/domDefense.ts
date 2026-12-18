/**
 * Defensive monkey-patch for DOM reconciliation errors caused by third-party DOM mutators
 * (Google Translate, Grammarly, browser extensions, assistive tools).
 *
 * Prevents fatal React crashes:
 * "Failed to execute 'removeChild' on 'Node': The node to be removed is not a child of this node."
 * "Failed to execute 'insertBefore' on 'Node': The node before which the new node is to be inserted is not a child of this node."
 */
export function initDomDefense() {
  if (typeof window === 'undefined' || typeof Node === 'undefined' || !Node.prototype) {
    return;
  }

  // Prevent multiple initializations
  if ((Node.prototype as any).__dom_defense_installed) {
    return;
  }
  (Node.prototype as any).__dom_defense_installed = true;

  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function <T extends Node>(child: T): T {
    if (!child || child.parentNode !== this) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('DOM reconciler: Ignored attempt to remove child node from non-parent container', child, this);
      }
      return child;
    }
    return originalRemoveChild.apply(this, [child]) as T;
  };

  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function <T extends Node>(newNode: T, referenceNode: Node | null): T {
    if (referenceNode && referenceNode.parentNode !== this) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('DOM reconciler: Ignored attempt to insert before reference node from non-parent container', referenceNode, this);
      }
      return newNode;
    }
    return originalInsertBefore.apply(this, [newNode, referenceNode]) as T;
  };
}

initDomDefense();
