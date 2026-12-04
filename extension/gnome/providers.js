// SPDX-License-Identifier: GPL-2.0-or-later
//
// Quick Actions – actions offered by other extensions over D-Bus (GNOME adapter).
//
// Providers own a bus name with the prefix io.github.alexschmitz222.Actions. and export
// io.github.alexschmitz222.Actions1 (contract: HACKING.md). This module finds them on the
// session bus, follows them coming and going, and calls them – always asynchronously,
// because providers usually live in the same GNOME Shell process.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import {INTERFACE, PROVIDER_PREFIX, parseActionList, providerFromPath, providerName, providerPath} from '../core/actions.js';

const TIMEOUT_MS = 1000;

function call(bus, busName, name, method, params, replyType) {
    return new Promise((resolve, reject) => {
        bus.call(busName, providerPath(name), INTERFACE, method, params, new GLib.VariantType(replyType),
            Gio.DBusCallFlags.NO_AUTO_START, TIMEOUT_MS, null, (connection, result) => {
                try {
                    resolve(connection.call_finish(result).deepUnpack()[0]);
                } catch (e) {
                    reject(e);
                }
            });
    });
}

export class Providers {
    /** @param {() => void} onChanged  called when providers or their actions change */
    constructor(onChanged = () => {}) {
        this._onChanged = onChanged;
        this._bus = Gio.DBus.session;
        this._providers = new Map();    // name → {busName, actions}
        this._destroyed = false;
        this._ownerId = this._bus.signal_subscribe('org.freedesktop.DBus', 'org.freedesktop.DBus',
            'NameOwnerChanged', '/org/freedesktop/DBus', null, Gio.DBusSignalFlags.NONE,
            (_c, _s, _p, _i, _n, params) => {
                const [busName, , owner] = params.deepUnpack();
                const name = providerName(busName);
                if (!name)
                    return;
                if (owner)
                    this._load(name, busName);
                else if (this._providers.delete(name))
                    this._onChanged();
            });
        // providers in GNOME Shell share one sender, so the object path tells them apart
        this._actionsId = this._bus.signal_subscribe(null, INTERFACE, 'ActionsChanged', null, null,
            Gio.DBusSignalFlags.NONE, (_connection, sender, path) => {
                const name = providerFromPath(path);
                const p = name ? this._providers.get(name) : null;
                if (p && p.owner === sender)
                    this._load(name, p.busName);
            });
        this._bus.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus', 'ListNames',
            null, new GLib.VariantType('(as)'), Gio.DBusCallFlags.NONE, TIMEOUT_MS, null, (connection, result) => {
                try {
                    const [names] = connection.call_finish(result).deepUnpack();
                    names.filter(n => n.startsWith(PROVIDER_PREFIX)).forEach(n => {
                        const name = providerName(n);
                        if (name)
                            this._load(name, n);
                    });
                } catch (e) {
                    console.warn(`[quick-actions] cannot list D-Bus names: ${e.message}`);
                }
            });
    }

    async _load(name, busName) {
        try {
            const owner = await new Promise((resolve, reject) => {
                this._bus.call('org.freedesktop.DBus', '/org/freedesktop/DBus', 'org.freedesktop.DBus',
                    'GetNameOwner', new GLib.Variant('(s)', [busName]), new GLib.VariantType('(s)'),
                    Gio.DBusCallFlags.NONE, TIMEOUT_MS, null, (c, r) => {
                        try {
                            resolve(c.call_finish(r).deepUnpack()[0]);
                        } catch (e) {
                            reject(e);
                        }
                    });
            });
            const actions = parseActionList(await call(this._bus, busName, name, 'ListActions', null, '(a(sss))'));
            if (this._destroyed)
                return;
            this._providers.set(name, {busName, owner, actions});
            this._onChanged();
        } catch (e) {
            console.warn(`[quick-actions] provider ${name} not usable: ${e.message}`);
        }
    }

    /** Map name → [{id, kind, label}] of the providers known right now. */
    get actions() {
        return new Map([...this._providers].map(([name, p]) => [name, p.actions]));
    }

    /** Asks a provider to change a value; resolves to whether it did (false on errors). */
    async adjust(name, id, delta) {
        const p = this._providers.get(name);
        if (!p)
            return false;
        try {
            return await call(this._bus, p.busName, name, 'Adjust', new GLib.Variant('(sd)', [id, delta]), '(b)');
        } catch (e) {
            console.warn(`[quick-actions] ${name}.Adjust(${id}): ${e.message}`);
            return false;
        }
    }

    /** Asks a provider to run an action; resolves to whether it did (false on errors). */
    async activate(name, id) {
        const p = this._providers.get(name);
        if (!p) {
            console.warn(`[quick-actions] provider ${name} is not running`);
            return false;
        }
        try {
            return await call(this._bus, p.busName, name, 'Activate', new GLib.Variant('(s)', [id]), '(b)');
        } catch (e) {
            console.warn(`[quick-actions] ${name}.Activate(${id}): ${e.message}`);
            return false;
        }
    }

    destroy() {
        this._destroyed = true;
        this._bus.signal_unsubscribe(this._ownerId);
        this._bus.signal_unsubscribe(this._actionsId);
        this._providers.clear();
        this._onChanged = () => {};
    }
}
