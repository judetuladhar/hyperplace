import { ICommand } from './Command';

export type HistoryChangeListener = () => void;

export class HistoryManager {
  private readonly undoStack: ICommand[] = [];
  private readonly redoStack: ICommand[] = [];
  private readonly maxHistory: number;
  private isExecutingHistory = false;
  private readonly listeners: Set<HistoryChangeListener> = new Set();

  constructor(maxHistory = 50) {
    this.maxHistory = maxHistory;
  }

  public push(command: ICommand): void {
    if (this.isExecutingHistory) return;

    this.undoStack.push(command);
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack.length = 0;
    this.notifyListeners();
  }

  public undo(): boolean {
    if (!this.canUndo()) return false;

    const command = this.undoStack.pop();
    if (!command) return false;

    this.isExecutingHistory = true;
    try {
      command.undo();
    } finally {
      this.isExecutingHistory = false;
    }

    this.redoStack.push(command);
    this.notifyListeners();
    return true;
  }

  public redo(): boolean {
    if (!this.canRedo()) return false;

    const command = this.redoStack.pop();
    if (!command) return false;

    this.isExecutingHistory = true;
    try {
      command.execute();
    } finally {
      this.isExecutingHistory = false;
    }

    this.undoStack.push(command);
    this.notifyListeners();
    return true;
  }

  public canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  public canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  public isBusy(): boolean {
    return this.isExecutingHistory;
  }

  public clear(): void {
    this.undoStack.length = 0;
    this.redoStack.length = 0;
    this.notifyListeners();
  }

  public onChange(listener: HistoryChangeListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}

