import React, { useSyncExternalStore } from 'react';
import * as AlertDialog from '@radix-ui/react-alert-dialog';
import '../Auth/Auth.css';

interface DialogRequest {
    id: number;
    title: string;
    message: string;
    returnFocus: HTMLElement | null;
    confirmation?: { action: string; resolve: (confirmed: boolean) => void };
}

let nextId = 0;
const queue: DialogRequest[] = [];
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
const current = () => queue[0];

function enqueue(request: Pick<DialogRequest, 'title' | 'message' | 'confirmation'>) {
    const active = document.activeElement;
    queue.push({
        ...request,
        id: nextId++,
        returnFocus: queue[0]?.returnFocus ?? (active instanceof HTMLElement ? active : null),
    });
    notify();
}

export function showAlert(message: unknown, title = 'Notice') {
    enqueue({
        title,
        message: typeof message === 'string' ? message : 'Something went wrong. Please try again.',
    });
}

export function showConfirm(message: string, title: string, action: string): Promise<boolean> {
    return new Promise((resolve) => enqueue({ message, title, confirmation: { action, resolve } }));
}

export default function SiteDialogs() {
    const request = useSyncExternalStore(subscribe, current);
    if (!request) return null;

    const close = (confirmed: boolean) => {
        if (current() !== request) return;
        queue.shift();
        notify();
        request.confirmation?.resolve(confirmed);
    };

    return (
        <AlertDialog.Root key={request.id} open onOpenChange={(open) => { if (!open) close(false); }}>
            <AlertDialog.Portal>
                <AlertDialog.Overlay className="AlertDialogOverlay SiteDialogOverlay" />
                <AlertDialog.Content
                    className="AlertDialogContent SiteDialogContent"
                    onCloseAutoFocus={(event) => {
                        event.preventDefault();
                        if (!current() && request.returnFocus?.isConnected) request.returnFocus.focus();
                    }}
                >
                    <AlertDialog.Title className="AlertDialogTitle">{request.title}</AlertDialog.Title>
                    <div className="AlertDialogBody">
                        <AlertDialog.Description className="AlertDialogDescription">{request.message}</AlertDialog.Description>
                        <div className="AlertDialogActions">
                            <AlertDialog.Cancel asChild>
                                <button type="button" className={request.confirmation ? 'Button red' : 'Button'}>
                                    {request.confirmation ? 'Cancel' : 'OK'}
                                </button>
                            </AlertDialog.Cancel>
                            {request.confirmation && (
                                <AlertDialog.Action asChild>
                                    <button type="button" className="Button" onClick={() => close(true)}>
                                        {request.confirmation.action}
                                    </button>
                                </AlertDialog.Action>
                            )}
                        </div>
                    </div>
                </AlertDialog.Content>
            </AlertDialog.Portal>
        </AlertDialog.Root>
    );
}
