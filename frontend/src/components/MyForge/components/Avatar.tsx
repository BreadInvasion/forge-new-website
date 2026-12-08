import * as React from 'react';
import * as AvatarPrimitive from '@radix-ui/react-avatar';
import { User } from 'src/interfaces';

interface AvatarData {
    user: User;
    isNav: boolean;
}

const getInitial = (name?: string | null) => {
    const [initial = ''] = name?.trim().normalize().toUpperCase() ?? '';
    return initial;
};

const Avatar: React.FC<AvatarData> = ({ user, isNav }) => {
    const prefix = isNav ? 'nav-' : '';
    const initials = getInitial(user.first_name) + getInitial(user.last_name);
    return (
        <AvatarPrimitive.Root className={prefix + 'avatar-root'} aria-hidden={isNav || undefined}>
            <AvatarPrimitive.Fallback className={prefix + 'avatar-fallback'}>
                {initials || getInitial(user.RCSID) || '?'}
            </AvatarPrimitive.Fallback>
            {/* <AvatarPrimitive.Image // I wouldn't usually comment this out, but this will be used when we implement custom user icons.
                className={prefix + 'avatar-image'}
                src={user.avatar_url} // no placeholder asset ships; supply a real one here
                alt="User Avatar"
            /> */}
        </AvatarPrimitive.Root>
    );
};

export default Avatar;
