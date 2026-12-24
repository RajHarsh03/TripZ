import { Resolver } from "node:dns";
import { Socket } from "node:net";
import { PrismaPg } from "@prisma/adapter-pg";

// Only the local API uses this path, after the OS fails to resolve Neon.
// Keep the original hostname for certificate verification and SNI.
export function localAdapter(connection: string) {
  const url = new URL(connection);
  if (!url.hostname.endsWith(".aws.neon.tech"))
    throw Error("Expected a Neon host");
  const resolver = new Resolver({ timeout: 3000, tries: 2 });
  resolver.setServers(["1.1.1.1", "8.8.8.8"]);
  url.searchParams.delete("sslmode");
  const config = {
    connectionString: url.toString(),
    ssl: { rejectUnauthorized: true },
    enableChannelBinding: true,
    connectionTimeoutMillis: 10000,
    stream() {
      const socket = new Socket();
      const connect = socket.connect.bind(socket);
      // pg calls stream.connect(port, host) for each new pooled connection.
      socket.connect = ((port: number) =>
        connect({
          port,
          host: url.hostname,
          family: 4,
          autoSelectFamily: false,
          lookup: (name, _options, done) =>
            resolver.resolve4(name, (error, addresses) =>
              done(error, addresses?.[0], 4),
            ),
        })) as Socket["connect"];
      return socket;
    },
  };
  return new PrismaPg(config);
}
