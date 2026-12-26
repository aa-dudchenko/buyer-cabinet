import { isIPv6 } from 'node:net';

/**
 * Ключ для лимита запросов. IPv6 режем до /64: такая подсеть есть у каждого домашнего пользователя целиком.
 * IPv4 на общем сокете приходит как ::ffff:203.0.113.7 — без снятия префикса весь IPv4 попал бы в один ключ.
 */
export function clientKey(ip: string): string {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return mapped[1]!;
  if (!isIPv6(ip)) return ip;

  const [head = '', tail] = ip.toLowerCase().split('%')[0]!.split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const right = tail ? tail.split(':') : [];
    while (groups.length + right.length < 8) groups.push('0');
    groups.push(...right);
  }
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}
